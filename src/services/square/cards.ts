import { squareClient } from '@/lib/square'
import { prisma } from '@/lib/prisma'
import { randomUUID } from 'crypto'

/** Save a card tokenized by Square Web Payments SDK to a customer's profile */
export async function saveCardOnFile(params: {
  memberId: string
  squareCustomerId: string
  cardNonce: string
  cardholderName?: string
}): Promise<{ cardId: string; last4: string; brand: string }> {
  const response = await squareClient.cards.create({
    idempotencyKey: randomUUID(),
    sourceId: params.cardNonce,
    card: {
      customerId: params.squareCustomerId,
      cardholderName: params.cardholderName,
    },
  })

  if (!response.card?.id) throw new Error('Failed to save card')

  const cardId = response.card.id
  const last4 = response.card.last4 ?? '****'
  const brand = response.card.cardBrand ?? 'UNKNOWN'

  await prisma.member.update({
    where: { id: params.memberId },
    data: { squareCardId: cardId },
  })

  return { cardId, last4, brand }
}

/** Retrieve card details for display (last4, brand, expiry) */
export async function getCardDetails(cardId: string) {
  try {
    const response = await squareClient.cards.get({ cardId })
    const card = response.card
    if (!card) return null
    return {
      cardId: card.id!,
      last4: card.last4 ?? '****',
      brand: card.cardBrand ?? 'UNKNOWN',
      expMonth: card.expMonth,
      expYear: card.expYear,
    }
  } catch {
    return null
  }
}

/** Remove a card from Square and clear from member record */
export async function removeCardOnFile(memberId: string, cardId: string): Promise<void> {
  await squareClient.cards.disable({ cardId }).catch(() => {})
  await prisma.member.update({
    where: { id: memberId },
    data: { squareCardId: null },
  })
}

export interface MemberCard {
  cardId: string
  last4: string
  brand: string
  expMonth: number | null
  expYear: number | null
  cardholderName: string | null
  /** The card quarterly billing and "Charge Card on File" use unless told otherwise */
  isDefault: boolean
}

/**
 * Every active card Square has on file for this member, default first. If the
 * member's default card is no longer active in Square it simply isn't listed,
 * so the admin can see there's nothing valid to charge and pick another.
 */
export async function listMemberCards(member: {
  squareCustomerId: string | null
  squareCardId: string | null
}): Promise<MemberCard[]> {
  if (!member.squareCustomerId) return []
  const cards: MemberCard[] = []
  for await (const card of await squareClient.cards.list({ customerId: member.squareCustomerId })) {
    if (!card.id || card.enabled === false) continue
    cards.push({
      cardId: card.id,
      last4: card.last4 ?? '****',
      brand: card.cardBrand ?? 'UNKNOWN',
      expMonth: card.expMonth != null ? Number(card.expMonth) : null,
      expYear: card.expYear != null ? Number(card.expYear) : null,
      cardholderName: card.cardholderName ?? null,
      isDefault: card.id === member.squareCardId,
    })
  }
  return cards.sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
}

/** True when the card is an active card on this member's Square customer */
export async function cardBelongsToMember(
  member: { squareCustomerId: string | null; squareCardId: string | null },
  cardId: string
): Promise<boolean> {
  const cards = await listMemberCards(member)
  return cards.some((c) => c.cardId === cardId)
}

