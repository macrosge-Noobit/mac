# macros.ge (Cloudflare Workers + D1)

1. ყველა ფაილი რეპოზიტორიის ძირშია.
2. Cloudflare → Workers & Pages → Create → Continue with GitHub → აირჩიეთ რეპოზიტორია.
   Deploy command: `npx wrangler deploy`. ბაზა `macros-db` თავად უნდა შეიქმნას.
3. Worker → Settings → Variables and Secrets: დაამატეთ Secret `SETUP_KEY` (მინ. 12 სიმბოლო).
4. გახსენით `/setup` და შექმენით ადმინი.
5. Worker → Settings → Domains & Routes → Add → Custom Domain: `macros.ge`, შემდეგ `www.macros.ge`.

ლოკალურად: `npm install`, `.dev.vars`-ში `SETUP_KEY=...`, `npm run dev`.

ფასები: `src/config.js`. ტექსტები: `src/lang.js`.

ჯერ არ არის: ონლაინ გადახდა, პაროლის აღდგენა, CAPTCHA, კონფიდენციალურობის პოლიტიკა.
