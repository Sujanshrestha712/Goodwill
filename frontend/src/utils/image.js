// Downscale + compress an image file in the browser before uploading, so
// screenshots/photos taken on a phone camera don't balloon the upload.
// Defaults to JPEG; pass format: 'image/png' for lossless output (e.g. QR
// codes, where JPEG artifacts risk breaking scannability) — quality is
// ignored by the canvas API for png, same as it would be uncalled.
export function fileToCompressedDataUrl(file, maxDim = 1200, quality = 0.7, format = 'image/jpeg') {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not a valid image.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const s = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * s);
          height = Math.round(height * s);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL(format, quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
