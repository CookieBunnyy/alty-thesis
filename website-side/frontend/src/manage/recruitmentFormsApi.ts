// Photos / scans of the recruitment form an applicant filled in.

export type ApplicantFormFile = {
  id: number; file_name: string; mime_type: string; size_bytes: number
  uploaded_by: string | null; uploaded_at: string; url: string
}

export const FORM_ACCEPT = ".png,.jpg,.jpeg,.webp,.pdf"

const MAX_IMAGE_SIDE = 2560
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

/** Re-encode large form photos before they are sent to the API or OCR. */
export async function compressRecruitmentImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file

  const image = await createImageBitmap(file, { imageOrientation: "from-image" })
  try {
    let scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.width, image.height))
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")
    if (!context) throw new Error("The photo couldn't be prepared for upload.")

    let quality = 0.9
    let blob: Blob
    while (true) {
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      context.fillStyle = "#fff"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      blob = await jpegBlob(canvas, quality)
      if (blob.size <= MAX_IMAGE_BYTES) break
      if (quality > 0.7) quality = Math.max(0.7, quality - 0.1)
      else if (Math.max(canvas.width, canvas.height) > 1024) {
        scale *= 0.85
        quality = 0.8
      } else throw new Error("The photo is still too large after compression. Choose a lower-resolution photo.")
    }

    if (blob.size >= file.size && file.size <= MAX_IMAGE_BYTES && scale === 1) return file
    const baseName = file.name.replace(/\.[^.]+$/, "") || "recruitment-form"
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: file.lastModified })
  } finally {
    image.close()
  }
}

function jpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error("The photo couldn't be prepared for upload."))
    }, "image/jpeg", quality)
  })
}

/** Upload each page; returns the names of the files that failed. */
export async function uploadForms(api: <T>(path: string, init?: RequestInit) => Promise<T>, applicantId: number, files: File[]) {
  const failed: string[] = []
  for (const file of files) {
    try {
      const prepared = await compressRecruitmentImage(file)
      const data = new FormData()
      data.append("file", prepared)
      await api(`/recruitment/applicants/${applicantId}/forms`, { method: "POST", body: data })
    } catch {
      failed.push(file.name)
    }
  }
  return failed
}
