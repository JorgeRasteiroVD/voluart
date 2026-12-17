import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { services, labels } from "../service-content.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFile(join(root, path), "utf8");
const config = await read("site-config.js");
const translations = await read("translations.js");
const { SITE_CONFIG: site, LANGUAGES: languages, COPY: copy, PHOTO_TEXT: photos } = JSON.parse(
  runInNewContext(`${config}\n${translations}\nJSON.stringify({ SITE_CONFIG, LANGUAGES, COPY, PHOTO_TEXT });`),
);
const codes = Object.keys(languages);
const template = await read("_templates/index.html");
const version = createHash("sha256")
  .update(config + translations + await read("styles.css") + await read("site.js"))
  .digest("hex").slice(0, 12);
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const absolute = (path) => new URL(path, site.origin).href;
const phone = site.phone.replace(/[^+\d]/g, "");
const endpoint = /^https:\/\//.test(site.formEndpoint) ? site.formEndpoint : "";
const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(site.location.replace(/\s+/g, " "))}`;

for (const [name, dictionary] of Object.entries({ COPY: copy, PHOTO_TEXT: photos })) {
  for (const [key, values] of Object.entries(dictionary)) {
    if (values.length !== codes.length || values.some((value) => typeof value !== "string" || !value.trim())) {
      throw new Error(`Incomplete ${name} translation: ${key}`);
    }
  }
}

function attribute(tag, name, value) {
  const pattern = new RegExp(`\\s${name}(?:="[^"]*")?(?=[\\s/>])`, "g");
  tag = tag.replace(pattern, "");
  return value === null ? tag : tag.replace(/\s*\/?>$/, (end) => ` ${name}="${escape(value)}"${end}`);
}

function head(code, index) {
  const info = languages[code];
  const title = copy.metaTitle[index];
  const description = copy.metaDescription[index];
  const image = absolute(site.socialImage.path);
  const meta = (kind, key, content) => `<meta ${kind}="${key}" content="${escape(content)}">`;
  const organizationID = absolute("/#organization");
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organizationID,
        name: "VOLUART",
        url: absolute("/"),
        logo: absolute("/assets/logo-voluart.png"),
        description,
        email: site.email,
        telephone: phone,
        address: { "@type": "PostalAddress", ...site.address },
        sameAs: [site.instagram],
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer service",
          email: site.email,
          telephone: phone,
        },
      },
      {
        "@type": "WebSite",
        "@id": absolute("/#website"),
        name: "VOLUART",
        url: absolute("/"),
        inLanguage: codes.map((key) => languages[key].tag),
        publisher: { "@id": organizationID },
      },
    ],
  };
  return [
    `<title>${escape(title)}</title>`,
    meta("name", "description", description),
    meta("name", "robots", "index, follow, max-image-preview:large"),
    `<link rel="canonical" href="${absolute(info.path)}">`,
    ...codes.map((key) => `<link rel="alternate" hreflang="${languages[key].tag}" href="${absolute(languages[key].path)}">`),
    `<link rel="alternate" hreflang="x-default" href="${absolute(languages.pt.path)}">`,
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", "VOLUART"),
    meta("property", "og:url", absolute(info.path)),
    meta("property", "og:locale", info.locale),
    ...codes.filter((key) => key !== code).map((key) => meta("property", "og:locale:alternate", languages[key].locale)),
    meta("property", "og:title", title),
    meta("property", "og:description", description),
    meta("property", "og:image", image),
    meta("property", "og:image:type", "image/webp"),
    meta("property", "og:image:width", site.socialImage.width),
    meta("property", "og:image:height", site.socialImage.height),
    meta("property", "og:image:alt", photos[site.socialImage.altKey][index]),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", title),
    meta("name", "twitter:description", description),
    meta("name", "twitter:image", image),
    meta("name", "twitter:image:alt", photos[site.socialImage.altKey][index]),
    `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2).replace(/</g, "\\u003c")}\n  </script>`,
  ].join("\n  ");
}

function render(code, index) {
  const text = (key) => {
    if (!copy[key]) throw new Error(`Unknown translation key: ${key}`);
    return copy[key][index];
  };
  const photo = (key) => {
    if (!photos[key]) throw new Error(`Unknown photograph: ${key}`);
    return photos[key][index];
  };
  let html = template.replace("{{LANG_TAG}}", languages[code].tag)
    .replace("{{LANG_CODE}}", code).replace("{{SEO_HEAD}}", head(code, index))
    .replaceAll("{{ASSET_VERSION}}", version);

  // data-t marks text-only leaves, matching the browser's textContent contract.
  html = html.replace(/<([a-z][\w-]*)\b([^>]*\bdata-t="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/gi,
    (_, tag, attributes, key, content) => {
      if (content.includes("<")) throw new Error(`data-t must be a text-only element: ${key}`);
      return `<${tag}${attributes}>${escape(text(key))}</${tag}>`;
    });
  html = html.replace(/<(a|address)\b([^>]*\bdata-contact="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g,
    (_, tag, attributes, key, content) => {
      let opening = `<${tag}${attributes}>`;
      const values = { email: [`mailto:${site.email}`, site.email], phone: [`tel:${phone}`, site.phone],
        instagram: [site.instagram], directions: [directions] };
      if (key === "address") content = escape(site.location);
      else {
        if (!values[key]) throw new Error(`Unknown contact key: ${key}`);
        const [href, label] = values[key];
        opening = attribute(opening, "href", href);
        if (label !== undefined) content = escape(label);
      }
      return `${opening}${content}</${tag}>`;
    });
  html = html.replace(/<[a-z][^>]*>/gi, (tag) => {
    const aria = tag.match(/\bdata-aria="([^"]+)"/);
    const image = tag.match(/\bdata-photo="([^"]+)"/);
    const hero = tag.match(/\bdata-hero-photo="([^"]+)"/);
    const lang = tag.match(/\bdata-lang="([^"]+)"/);
    if (aria) tag = attribute(tag, "aria-label", text(aria[1]));
    if (image) tag = attribute(tag, "alt", photo(image[1]));
    if (hero) tag = attribute(tag, "aria-label", `${text("heroShow")}: ${photo(hero[1])}`);
    if (lang) {
      tag = attribute(tag, "href", languages[lang[1]].path);
      tag = attribute(tag, "aria-label", languages[lang[1]].name);
      tag = attribute(tag, "aria-current", lang[1] === code ? "page" : null);
    }
    if (tag.includes("data-quote-link")) {
      tag = attribute(tag, "href", site.email && !endpoint
        ? `mailto:${site.email}?subject=${encodeURIComponent(text("quoteSubject"))}` : "#contact");
    }
    if (tag.includes('id="contact-unavailable"')) tag = attribute(tag, "hidden", endpoint || site.email ? "" : null);
    if (tag.includes('id="contact-email-only"')) tag = attribute(tag, "hidden", endpoint || !site.email ? "" : null);
    return tag.replace(/\b(src|href|poster)="assets\//g, '$1="/assets/');
  });
  html = html.replace(/(<span id="hero-caption"[^>]*>)[^<]*(<\/span>)/,
    (_, open, close) => `${open}${escape(photo("columns-double-interior"))}${close}`);
  if (/{{[A-Z_]+}}/.test(html)) throw new Error("Unresolved template placeholder");
  return html.replace("<!doctype html>", "<!doctype html>\n<!-- Generated by scripts/build.mjs. Edit _templates/index.html, translations.js or site-config.js. -->");
}

const outputs = new Map(codes.map((code, index) => [
  `${languages[code].path.slice(1)}index.html`, render(code, index),
]));
const serviceTemplate = await read("_templates/service.html");
for (const [index, code] of codes.entries()) {
  const homePath = languages[code].path;
  let home = outputs.get(`${homePath.slice(1)}index.html`);
  for (const service of services) {
    const url = absolute(service.paths[index]);
    const related = services.filter((entry) => entry.id !== service.id);
    const mail = `mailto:${site.email}?subject=${encodeURIComponent(copy.quoteSubject[index])}`;
    const pictures = service.photos.map((path, photoIndex) => {
      const panorama = path === "madeira-resina";
      return `<figure><img src="/assets/images/${path}.webp" width="${panorama ? 1672 : 1536}" height="${panorama ? 941 : 2048}" alt="${escape(photos[service.photoKeys[photoIndex]][index])}" loading="lazy" decoding="async"></figure>`;
    }).join("\n");
    const graph = {
      "@context": "https://schema.org", "@graph": [
        { "@type": "Service", "@id": `${url}#service`, name: service.name[index], description: service.description[index], url,
          provider: { "@type": "Organization", "@id": absolute("/#organization"), name: "VOLUART", url: absolute("/"), email: site.email, telephone: phone } },
        { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: labels.home[index], item: absolute(homePath) },
          { "@type": "ListItem", position: 2, name: service.name[index], item: url },
        ] },
      ],
    };
    let metadata = head(code, index)
      .replaceAll(escape(copy.metaTitle[index]), escape(service.title[index]))
      .replaceAll(escape(copy.metaDescription[index]), escape(service.description[index]))
      .replace(`rel="canonical" href="${absolute(homePath)}"`, `rel="canonical" href="${url}"`)
      .replace(`property="og:url" content="${absolute(homePath)}"`, `property="og:url" content="${url}"`)
      .replace(/^[ \t]*<link rel="alternate"[^>]+>\n/gm, "")
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(graph).replace(/</g, "\\u003c")}</script>`);
    metadata += codes.map((key, position) => `\n<link rel="alternate" hreflang="${languages[key].tag}" href="${absolute(service.paths[position])}">`).join("");
    metadata += `\n<link rel="alternate" hreflang="x-default" href="${absolute(service.paths[0])}">`;
    const values = {
      LANG: languages[code].tag, HEAD: metadata, VERSION: version,
      SKIP: escape(copy.skip[index]), LANGUAGE_LABEL: escape(copy.languageLabel[index]), BREADCRUMB_LABEL: escape(labels.breadcrumb[index]),
      HOME: homePath, HOME_LABEL: escape(labels.home[index]), NAME: escape(service.name[index]),
      H1: escape(service.h1[index]), INTRO: escape(service.intro[index]), HEADING: escape(service.heading[index]),
      PARAGRAPHS: service.paragraphs.map((row) => `<p class="body-copy">${escape(row[index])}</p>`).join(""),
      PROCESS: escape(labels.process[index]), STEPS: service.steps.map((row) => `<p class="body-copy">${escape(row[index])}</p>`).join(""),
      GALLERY: escape(labels.gallery[index]), PICTURES: pictures,
      CAPTION: escape(labels[service.conceptual ? "concept" : "portfolio"][index]),
      MAIL: escape(mail), QUOTE: escape(labels.quote[index]), EMAIL: escape(site.email), PHONE: escape(site.phone), TEL: phone,
      RELATED: escape(labels.related[index]), RELATED_LINKS: related.map((entry) => `<a href="${entry.paths[index]}">${escape(entry.name[index])} ↗</a>`).join("\n"),
      LANGUAGES: codes.map((key, position) => `<a href="${service.paths[position]}" lang="${languages[key].tag}" hreflang="${languages[key].tag}" aria-label="${escape(languages[key].name)}"${position === index ? ' aria-current="page"' : ""}>${key.toUpperCase()}</a>`).join(""),
    };
    const html = serviceTemplate.replace(/{{([A-Z0-9_]+)}}/g, (_, key) => {
      if (!(key in values)) throw new Error(`Unknown service placeholder ${key}`);
      return values[key];
    });
    outputs.set(`${service.paths[index].slice(1)}index.html`, html);
    const contextual = `<a class="text-link service-discover" href="${service.paths[index]}">${escape(labels.more[index])} · ${escape(service.name[index])}</a>`;
    const anchors = { sculptures: "serviceSculptureBody", architecture: "serviceArchitectureBody", installations: "serviceInstallationsBody", wood: "woodResinClosing" };
    if (!anchors[service.id]) throw new Error(`Define a homepage anchor for ${service.id}`);
    home = home.replace(new RegExp(`(<p[^>]*data-t="${anchors[service.id]}"[^>]*>[\\s\\S]*?<\\/p>)`), `$1\n${contextual}`);
  }
  outputs.set(`${homePath.slice(1)}index.html`, home);
}
outputs.set("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${absolute("/sitemap.xml")}\n`);
const pagePaths = [...codes.map((code) => languages[code].path), ...services.flatMap((service) => service.paths)];
outputs.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pagePaths.map((path) => `  <url><loc>${absolute(path)}</loc></url>`).join("\n")}\n</urlset>\n`);

const check = process.argv.includes("--check");
let stale = false;
for (const [path, content] of outputs) {
  const previous = await read(path).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (previous !== content) {
    if (check) {
      console.error(`Needs generation: ${path}`);
      stale = true;
    } else {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
      console.log(`Generated ${path}`);
    }
  }
}
if (check && stale) process.exitCode = 1;
else console.log(`${outputs.size} static files ${check ? "verified" : "ready"}; no dependencies required.`);
