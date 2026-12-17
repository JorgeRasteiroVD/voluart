"""Validate the generated public pages using Python's standard library only."""

import json
from html.parser import HTMLParser
from pathlib import Path
import subprocess
from urllib.parse import parse_qs, unquote, urlsplit
from urllib.robotparser import RobotFileParser
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads(subprocess.check_output([
    "node", "-e",
    'const fs = require("node:fs"), vm = require("node:vm");'
    'process.stdout.write(vm.runInNewContext('
    'fs.readFileSync("site-config.js", "utf8") + "\\n" + '
    'fs.readFileSync("translations.js", "utf8") + '
    '"\\nJSON.stringify({ SITE_CONFIG, LANGUAGES, COPY, PHOTO_TEXT })"));',
], cwd=ROOT, text=True))
SITE = DATA["SITE_CONFIG"]
LANGUAGES = DATA["LANGUAGES"]
ORIGIN = SITE["origin"]
EXPECTED_ALTERNATES = {value["tag"]: ORIGIN + value["path"] for value in LANGUAGES.values()}
EXPECTED_ALTERNATES["x-default"] = ORIGIN + "/"


class Document(HTMLParser):
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.nodes = []
        self.stack = []
        self.feed(source)

    def handle_starttag(self, tag, attributes):
        node = {"tag": tag, "attrs": dict(attributes), "text": "", "parents": self.stack.copy()}
        self.nodes.append(node)
        if tag not in self.VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attributes):
        self.handle_starttag(tag, attributes)
        if tag not in self.VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index]["tag"] == tag:
                del self.stack[index:]
                return

    def handle_data(self, data):
        for node in self.stack:
            node["text"] += data

    def find(self, tag=None, **attributes):
        return [node for node in self.nodes if (not tag or node["tag"] == tag)
                and all(node["attrs"].get(key) == value for key, value in attributes.items())]

    def one(self, tag=None, **attributes):
        nodes = self.find(tag, **attributes)
        assert len(nodes) == 1, (tag, attributes, len(nodes))
        return nodes[0]


def visible(node):
    return all("hidden" not in item["attrs"] for item in [node, *node["parents"]])


def local_file(url):
    path = unquote(urlsplit(url).path)
    assert path.startswith("/"), f"Resource must be root-relative: {url}"
    target = ROOT / path.lstrip("/")
    return target / "index.html" if path.endswith("/") else target


for index, (code, info) in enumerate(LANGUAGES.items()):
    path = info["path"]
    source = local_file(path).read_text()
    doc = Document(source)
    canonical = ORIGIN + path
    title = DATA["COPY"]["metaTitle"][index]
    description = DATA["COPY"]["metaDescription"][index]
    assert "{{" not in source, "Unresolved template placeholder"
    assert doc.one("html")["attrs"]["lang"] == info["tag"]
    assert doc.one("html")["attrs"]["data-language"] == code
    assert doc.one("title")["text"] == title
    assert doc.one("meta", name="description")["attrs"]["content"] == description
    assert doc.one("link", rel="canonical")["attrs"]["href"] == canonical
    alternates = doc.find("link", rel="alternate")
    assert len(alternates) == 5
    assert {node["attrs"]["hreflang"]: node["attrs"]["href"] for node in alternates} == EXPECTED_ALTERNATES
    robots = doc.one("meta", name="robots")["attrs"]["content"]
    assert "noindex" not in robots and "nofollow" not in robots
    assert doc.one("meta", property="og:url")["attrs"]["content"] == canonical
    assert doc.one("meta", property="og:locale")["attrs"]["content"] == info["locale"]
    for kind, prefix in [("property", "og"), ("name", "twitter")]:
        for field, expected in [("title", title), ("description", description),
                                ("image", ORIGIN + SITE["socialImage"]["path"]),
                                ("image:alt", DATA["PHOTO_TEXT"][SITE["socialImage"]["altKey"]][index])]:
            assert doc.one("meta", **{kind: f"{prefix}:{field}"})["attrs"]["content"] == expected
    assert local_file(SITE["socialImage"]["path"]).is_file()
    assert SITE["socialImage"]["width"] > SITE["socialImage"]["height"]

    ids = [node["attrs"]["id"] for node in doc.nodes if "id" in node["attrs"]]
    assert len(ids) == len(set(ids)), "Duplicate HTML IDs"
    for node in doc.nodes:
        attrs = node["attrs"]
        if "data-t" in attrs:
            assert node["text"] == DATA["COPY"][attrs["data-t"]][index], attrs["data-t"]
        if "data-aria" in attrs:
            assert attrs["aria-label"] == DATA["COPY"][attrs["data-aria"]][index], attrs["data-aria"]
        if "data-photo" in attrs:
            assert attrs["alt"] == DATA["PHOTO_TEXT"][attrs["data-photo"]][index], attrs["data-photo"]
        if node["tag"] == "img":
            assert "alt" in attrs
            if "src" in attrs:
                assert int(attrs["width"]) > 0 and int(attrs["height"]) > 0
        for key in ["href", "src", "poster"]:
            if key not in attrs:
                continue
            url = attrs[key]
            if url.startswith("#"):
                assert url[1:] in ids, url
            elif not urlsplit(url).scheme:
                assert local_file(url).is_file(), f"Missing local target: {url}"
            assert not (node["tag"] == "a" and "lang" in parse_qs(urlsplit(url).query)), url

    assert doc.one("h1")["text"] == DATA["COPY"]["heroTitle"][index]
    sections = [node["attrs"]["id"] for node in doc.find("section")]
    assert sections == ["home", "about", "services", "madeira-resina", "projects", "process", "videos", "contact"]
    assert visible(doc.one(id="madeira-resina"))
    assert doc.one(id="hero-caption")["text"] == DATA["PHOTO_TEXT"]["columns-double-interior"][index]
    assert "Moledo" in doc.one(**{"data-t": "aboutOne"})["text"]
    assert len(doc.find("a", **{"data-gallery": "sculptures"})) == 1
    assert len([node for node in doc.nodes if "data-gallery" in node["attrs"]]) == 4
    for key, value in LANGUAGES.items():
        links = doc.find("a", **{"data-lang": key})
        assert len(links) == 2
        for link in links:
            assert link["attrs"]["href"] == value["path"]
            assert (link["attrs"].get("aria-current") == "page") == (key == code)
    for identifier, href in [("contact-email", f'mailto:{SITE["email"]}'),
                             ("contact-phone", "tel:" + "".join(char for char in SITE["phone"] if char in "+0123456789")),
                             ("contact-instagram", SITE["instagram"])]:
        contact = doc.one(id=identifier)
        assert contact["attrs"]["href"] == href and visible(contact), identifier
    assert doc.one(id="contact-location")["text"] == SITE["location"]
    assert visible(doc.one(id="contact-email-only"))
    for quote in [node for node in doc.nodes if "data-quote-link" in node["attrs"]]:
        url = urlsplit(quote["attrs"]["href"])
        assert url.scheme == "mailto" and url.path == SITE["email"]
        assert parse_qs(url.query)["subject"] == [DATA["COPY"]["quoteSubject"][index]]

    schema = json.loads(doc.one("script", type="application/ld+json")["text"])
    assert schema["@context"] == "https://schema.org"
    graph = {node["@type"]: node for node in schema["@graph"]}
    assert set(graph) == {"Organization", "WebSite"}
    org, website = graph["Organization"], graph["WebSite"]
    assert org["email"] == SITE["email"] and org["address"]["postalCode"] == "4910-243"
    assert org["description"] == description and org["address"]["addressCountry"] == "PT"
    assert org["sameAs"] == [SITE["instagram"]]
    assert org["contactPoint"]["email"] == SITE["email"]
    assert website["inLanguage"] == [value["tag"] for value in LANGUAGES.values()]
    assert website["publisher"]["@id"] == org["@id"]
    assert website["url"] == ORIGIN + "/"
    assert not {"review", "aggregateRating", "openingHours"}.intersection(org)
    print(f"PASS {path}: initial translations, metadata, hreflang, schema, resources, anchors and contacts")

robots = RobotFileParser()
robots.parse((ROOT / "robots.txt").read_text().splitlines())
assert robots.site_maps() == [ORIGIN + "/sitemap.xml"]
for info in LANGUAGES.values():
    assert robots.can_fetch("Googlebot", ORIGIN + info["path"])
sitemap = ET.parse(ROOT / "sitemap.xml").getroot()
namespace = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
assert sitemap.tag == namespace + "urlset"
urls = sitemap.findall(namespace + "url")
services = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", 'import {services} from "./service-content.mjs"; console.log(JSON.stringify(services));'], cwd=ROOT, text=True))
service_labels = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", 'import {labels} from "./service-content.mjs"; console.log(JSON.stringify(labels));'], cwd=ROOT, text=True))
expected_urls = set(EXPECTED_ALTERNATES.values())
for service in services:
    alternates = {info["tag"]: ORIGIN + service["paths"][index] for index, info in enumerate(LANGUAGES.values())}
    alternates["x-default"] = ORIGIN + service["paths"][0]
    for index, (code, info) in enumerate(LANGUAGES.items()):
        path = service["paths"][index]
        expected_urls.add(ORIGIN + path)
        source = local_file(path).read_text()
        doc = Document(source)
        assert "{{" not in source
        assert doc.one("html")["attrs"]["lang"] == info["tag"]
        assert doc.one("title")["text"] == service["title"][index]
        assert doc.one("h1")["text"] == service["h1"][index]
        skip = doc.one("a", **{"class": "skip-link"})
        assert skip["attrs"]["href"] == "#main" and skip["text"] == DATA["COPY"]["skip"][index]
        assert doc.one("main", id="main")["attrs"]["tabindex"] == "-1"
        assert doc.one(role="group")["attrs"]["aria-label"] == DATA["COPY"]["languageLabel"][index]
        assert doc.one("nav")["attrs"]["aria-label"] == service_labels["breadcrumb"][index]
        assert doc.one("meta", name="description")["attrs"]["content"] == service["description"][index]
        assert doc.one("link", rel="canonical")["attrs"]["href"] == ORIGIN + path
        assert {node["attrs"]["hreflang"]: node["attrs"]["href"] for node in doc.find("link", rel="alternate")} == alternates
        ids = {node["attrs"]["id"] for node in doc.nodes if "id" in node["attrs"]}
        for node in doc.nodes:
            for key in ["href", "src"]:
                value = node["attrs"].get(key)
                if value and not urlsplit(value).scheme:
                    assert value[1:] in ids if value.startswith("#") else local_file(value).is_file(), value
        schema = json.loads(doc.one("script", type="application/ld+json")["text"])
        graph = {node["@type"]: node for node in schema["@graph"]}
        assert set(graph) == {"Service", "BreadcrumbList"}
        assert graph["Service"]["url"] == ORIGIN + path
        assert graph["BreadcrumbList"]["itemListElement"][-1]["item"] == ORIGIN + path
        for position, language in enumerate(LANGUAGES.values()):
            assert doc.one("a", hreflang=language["tag"])["attrs"]["href"] == service["paths"][position]
        home = Document(local_file(info["path"]).read_text())
        assert home.one("a", href=path)["attrs"]["class"] == "text-link service-discover"
        for other in services:
            if other["id"] != service["id"]:
                assert doc.one("a", href=other["paths"][index])
        assert robots.can_fetch("Googlebot", ORIGIN + path)
        print(f"PASS {path}: service content, metadata, equivalents, resources and schema")
assert len(urls) == len(LANGUAGES) * (1 + len(services))
assert {node.find(namespace + "loc").text for node in urls} == expected_urls
print(f"PASS robots.txt and sitemap.xml: {len(urls)} crawlable canonical URLs")
