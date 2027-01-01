import { html } from './html.js';

// Google-ის ჩაშენებული რუკა მისამართის მიხედვით (გასაღები არ სჭირდება)
export const mapFrame = (ctx, query) => html`<iframe class="map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="${ctx.t('address')}"
  src="https://www.google.com/maps?q=${encodeURIComponent(query)}&hl=${ctx.lang}&z=16&output=embed"></iframe>`;
