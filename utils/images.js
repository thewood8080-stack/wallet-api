// images.js: תמונות קבלה פרטיות ב-Cloudinary. במסד נשמר: private:<public_id>.<format>
const cloudinary = require('cloudinary').v2;

const parse = (image) => {
  if (image.startsWith('private:')) {
    const [, id, format] = image.slice(8).match(/^(.*)\.(\w+)$/);
    return { id, format, type: 'authenticated' };
  }
  // תמונה ישנה: כתובת ציבורית
  const m = image.match(/\/image\/upload\/(?:v\d+\/)?(.+)\.(\w+)$/);
  return m && { id: m[1], format: m[2], type: 'upload' };
};

const imageUrl = (image) => {
  const p = parse(image);
  if (p && p.type === 'authenticated') {
    return cloudinary.utils.private_download_url(p.id, p.format, { type: p.type, expires_at: Math.floor(Date.now() / 1000) + 60 });
  }
  return image;
};

const removeImage = async (image) => {
  const p = image && parse(image);
  if (!p) return;
  try { await cloudinary.uploader.destroy(p.id, { type: p.type, invalidate: true }); }
  catch (e) { console.error('image delete failed:', e.message); }
};

// הפיכת תמונה ציבורית ישנה לפרטית
const makePrivate = async (image) => {
  const p = parse(image);
  if (!p || p.type !== 'upload') return image;
  await cloudinary.uploader.rename(p.id, p.id, { type: 'upload', to_type: 'authenticated', invalidate: true });
  return `private:${p.id}.${p.format}`;
};

module.exports = { imageUrl, removeImage, makePrivate };
