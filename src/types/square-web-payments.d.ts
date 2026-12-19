// Minimal typing for the Square Web Payments SDK loaded from square.js
export interface SquareCardField {
  attach: (selector: string) => Promise<void>
  tokenize: () => Promise<{ status: string; token?: string; errors?: { message: string }[] }>
  destroy: () => Promise<void>
}

declare global {
  interface Window {
    Square?: {
      payments: (appId: string, locationId: string) => Promise<{
        card: () => Promise<SquareCardField>
      }>
    }
  }
}
