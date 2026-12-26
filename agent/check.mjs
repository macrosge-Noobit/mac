// გაშვება ატვირთვამდე: node agent/check.mjs
import list from './companies.js';
import { clean } from './import.js';

const cats = ['მშენებლობა', 'კვების პროდუქტები', 'ვაჭრობა', 'სასტუმროები და რესტორნები', 'ტრანსპორტი და ლოჯისტიკა', 'ჯანდაცვა',
  'განათლება', 'საინფორმაციო ტექნოლოგიები', 'ფინანსები და დაზღვევა', 'სოფლის მეურნეობა', 'ავტომობილები', 'მომსახურება'];
const seen = new Set(), bad = [];
list.forEach((e, i) => {
  const ok = clean(e);
  if (!ok) return bad.push(`#${i + 1}: აკლია name_ka, category, website ან source`);
  if (!cats.includes(ok.category)) bad.push(`#${i + 1}: უცნობი კატეგორია "${ok.category}"`);
  for (const k of [ok.d.name_ka, ok.d.website, ok.d.tax_id].filter(Boolean)) {
    if (seen.has(k)) bad.push(`#${i + 1}: გამეორებულია "${k}"`);
    seen.add(k);
  }
});
console.log(bad.length ? bad.join('\n') : `OK: ${list.length} ჩანაწერი`);
process.exit(bad.length ? 1 : 0);
