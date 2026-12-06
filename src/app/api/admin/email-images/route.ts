import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import sharp from 'sharp'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { appUrl } from '@/lib/resend'

// Emails are 600px wide; 1200px stays sharp on high-resolution phones.
const MAX_WIDTH = 1200
const MAX_BASE64 = 11_000_000

/** Absolute URL, since mail apps load images from outside the site. */
const emailImageUrl = (id: string) => `${appUrl}/api/email-images/${id}`

async function requireAdmin() {
  const session = await getServerSession(authOptions)
  return session?.user.role === 'ADMIN'
}

// GET — recently uploaded images, to reuse in another email
export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const images = await prisma.emailImage.findMany({
    orderBy: { createdAt: 'desc' },
    take: 24,
    select: { id: true, width: true, height: true, filename: true, createdAt: true },
  })
  return NextResponse.json({ images: images.map((i) => ({ ...i, url: emailImageUrl(i.id) })) })
}

// POST { imageBase64, filename? } → { url }
// Re-encodes to what every mail app can show: JPEG, or PNG when the image has
// transparency (logos). Not WebP — desktop Outlook can't display it. Also strips
// EXIF, including phone GPS location.
export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { imageBase64, filename } = await req.json().catch(() => ({}))
  if (typeof imageBase64 !== 'string' || !imageBase64) {
    return NextResponse.json({ error: 'Choose an image to upload.' }, { status: 400 })
  }
  if (imageBase64.length > MAX_BASE64) {
    return NextResponse.json({ error: 'That image is too large — try one under 8MB.' }, { status: 413 })
  }

  let output: { data: Buffer; info: sharp.OutputInfo }
  let contentType: string
  try {
    const input = sharp(Buffer.from(imageBase64, 'base64'), { limitInputPixels: 50_000_000 })
    const { hasAlpha } = await input.metadata()
    const resized = input.rotate().resize({ width: MAX_WIDTH, withoutEnlargement: true })
    if (hasAlpha) {
      output = await resized.png({ compressionLevel: 9, palette: true }).toBuffer({ resolveWithObject: true })
      contentType = 'image/png'
    } else {
      output = await resized.jpeg({ quality: 80, mozjpeg: true }).toBuffer({ resolveWithObject: true })
      contentType = 'image/jpeg'
    }
  } catch {
    return NextResponse.json({ error: "That file isn't an image we can read. Try a JPEG or PNG." }, { status: 422 })
  }

  const image = await prisma.emailImage.create({
    data: {
      data: output.data,
      contentType,
      width: output.info.width,
      height: output.info.height,
      filename: typeof filename === 'string' ? filename.slice(0, 120) : null,
    },
    select: { id: true },
  })
  return NextResponse.json({ url: emailImageUrl(image.id), width: output.info.width, height: output.info.height }, { status: 201 })
}
