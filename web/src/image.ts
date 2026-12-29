/** The largest size that Claude reads without shrinking the image, so that its pixel coordinates match ours.
 *  https://platform.claude.com/docs/en/build-with-claude/vision-coordinates */
export function claudeSize(width: number, height: number, maxEdge = 2576, maxTokens = 4784): [number, number] {
  const fits = (w: number, h: number) => Math.ceil(w / 28) * 28 <= maxEdge && Math.ceil(h / 28) * 28 <= maxEdge && Math.ceil(w / 28) * Math.ceil(h / 28) <= maxTokens
  if (fits(width, height)) return [width, height]
  // Work in landscape, and swap the sides back for a portrait picture.
  if (height > width) { const [h, w] = claudeSize(height, width, maxEdge, maxTokens); return [w, h] }
  const ratio = width / height
  // Binary search for the widest size that still fits, keeping the aspect ratio.
  let low = 1, high = width
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (fits(mid, Math.max(Math.round(mid / ratio), 1))) low = mid
    else high = mid
  }
  return [low, Math.max(Math.round(low / ratio), 1)]
}

/** Shrinks a picture to that size and returns it as base64 JPEG. This also drops the place and time that phones store in photos. */
export async function preparePlan(file: File): Promise<{ data: string; url: string }> {
  let picture: ImageBitmap
  try { picture = await createImageBitmap(file) } catch { throw new Error("That file can't be opened as an image. Use a JPEG, PNG or WebP. If your plan is a PDF, take a screenshot of it.") }
  const [width, height] = claudeSize(picture.width, picture.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, 0, 0, width, height)
  picture.close()
  const url = canvas.toDataURL('image/jpeg', 0.9)
  return { data: url.slice(url.indexOf(',') + 1), url }
}
