// Browser-only helper: shrink a photo before uploading so phone pictures
// (often 5–10MB) go up quickly. The server re-encodes anyway.
export async function compressImage(
  file: File,
  maxEdge = 1800,
  /** Keep PNGs as PNG so logos and graphics keep their transparency */
  keepPng = false
): Promise<{ base64: string; type: string; dataUrl: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const type = keepPng && file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  const dataUrl = canvas.toDataURL(type, 0.88)
  return { base64: dataUrl.split(',')[1], type, dataUrl }
}
