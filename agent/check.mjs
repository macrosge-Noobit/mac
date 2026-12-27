// გაშვება ატვირთვამდე: node agent/check.mjs
import list from './companies.js';
import { clean } from './import.js';
import news from './news.js';
import { cleanNews } from './news-import.js';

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
news.forEach((e, i) => {
  if (!cleanNews(e)) return bad.push(`სიახლე #${i + 1}: აკლია title_ka, body_ka, date, category ან https source`);
  if (seen.has(e.source)) bad.push(`სიახლე #${i + 1}: გამეორებულია "${e.source}"`);
  seen.add(e.source);
});
console.log(bad.length ? bad.join('\n') : `OK: ${list.length} კომპანია, ${news.length} სიახლე`);
process.exit(bad.length ? 1 : 0);
