// migrate.js: רץ כשהשרת עולה. מעביר תמונות ישנות לפרטיות ומצפין מספרי שוברים ישנים
const Credit = require('../api/v1/models/credit');
const { makePrivate } = require('./images');
const { encryptText } = require('./secure');

const migrate = async () => {
  for (const credit of await Credit.find()) {
    try {
      const image = credit.image ? await makePrivate(credit.image) : credit.image;
      const voucherNumber = encryptText(credit.voucherNumber);
      if (image !== credit.image || voucherNumber !== credit.voucherNumber) {
        await Credit.updateOne({ _id: credit._id }, { image, voucherNumber });
      }
    } catch (e) { console.error('migrate failed:', credit._id, e.message); }
  }
};

module.exports = { migrate };
