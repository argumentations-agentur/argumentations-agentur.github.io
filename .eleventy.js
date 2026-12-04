// .eleventy.js (ESM)
import htmlmin from 'html-minifier-terser';
import markdownIt from 'markdown-it';
import { EleventyHtmlBasePlugin } from '@11ty/eleventy';
import { DateTime } from "luxon";
import createArgdownPlugin from "@argdown/markdown-it-plugin";
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

// Markdown-Plugins (CommonJS über createRequire)
const markdownItFootnote = require("markdown-it-footnote");
const markdownItContainer = require("markdown-it-container");
const markdownItTaskLists = require("markdown-it-task-lists");
const markdownItEmoji = require("markdown-it-emoji").full;
const markdownItBracketedSpans = require("markdown-it-bracketed-spans");
const markdownItAttrs = require("markdown-it-attrs");


// Argdown-Plugin 
const argdownConfig = { logLevel: "verbose" };
const markdownItArgdown = await createArgdownPlugin(argdownConfig);

// Parses Pandoc-style attributes: {.a .b #id key="value"}
function parseFenceAttrs(str) {
  const classes = [];
  const attrs = [];
  let id = null;
  const re = /\.([\w-]+)|#([\w:-]+)|([\w-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    if (m[1]) classes.push(m[1]);
    else if (m[2]) id = m[2];
    else attrs.push([m[3], m[4]]);
  }
  return { classes, id, attrs };
}

const fencedDiv = {
  validate: (params) => /^\{.*\}$/.test(params.trim()),
  render: (tokens, idx) => {
    const token = tokens[idx];
    if (token.nesting !== 1) return '</div>\n';
    const esc = markdownIt().utils.escapeHtml;

    // markdown-it-attrs puts the {...} content into token.attrs;
    // fall back to parsing token.info in case it was left there
    const pairs = (token.attrs || []).map(([k, v]) => [k, v]);
    const parsed = parseFenceAttrs(token.info || '');
    if (parsed.classes.length) pairs.push(['class', parsed.classes.join(' ')]);
    if (parsed.id) pairs.push(['id', parsed.id]);
    pairs.push(...parsed.attrs);

    let html = '<div';
    let style = '';
    for (const [k, v] of pairs) {
      if (k === 'width') style += `width:${esc(v)};`;
      else html += ` ${esc(k)}="${esc(v)}"`;
    }
    if (style) html += ` style="${style}"`;
    return html + '>\n';
  }
};

// Markdown-It-Instanz mit allen Plugins
const calloutTypes = ["info", "info2", "infotr", "infocent", "warning"];

const mdiInstance = markdownIt
  ({
    html: true,
    breaks: true,
    linkify: true,
    typographer: true
    })
.use(markdownItArgdown)
.use(markdownItFootnote)       // Plugin direkt verwenden
.use(markdownItTaskLists)     // Plugin direkt verwenden
.use(markdownItEmoji)          // Plugin direkt verwenden
.use(markdownItBracketedSpans)   // new, before attrs
.use(markdownItAttrs)
.use(markdownItContainer, "fenced-div", fencedDiv)   // im Zuge der Olympia-Blogbeitrag-Anpassung eingefügt

for (const type of calloutTypes) {
  mdiInstance.use(markdownItContainer, type, {
    render: (tokens, idx) =>
      tokens[idx].nesting === 1
        ? `<div class="callout ${type}">\n`
        : '</div>\n'
  });
}

// Umweltvariablen für Eleventy 3.x
const isPages = process.env.ELEVENTY_ENV === 'pages';
const isProdDeployment = Boolean(
  process.env.ELEVENTY_RUN_MODE &&
  process.env.ELEVENTY_RUN_MODE === 'build'
);
const outDir = isPages ? 'docs' : '_site';

// EINZIGER export default
export default async function(eleventyConfig) {
  // PLUGINS
  eleventyConfig.addPlugin(EleventyHtmlBasePlugin);

  // Markdown-Library
  eleventyConfig.setLibrary("md", mdiInstance);

  // Human readable date
  eleventyConfig.addFilter("readableDate", (dateObj) => {
    return DateTime.fromJSDate(dateObj, { zone: "utc" }).toFormat("dd LLL yyyy");
  });

  // Filter to render markdown from string
  eleventyConfig.addFilter('markdown', function(value) {
    return mdiInstance.render(value);
  });

  // Rebuild on CSS changes
  eleventyConfig.addWatchTarget('./src/_includes/css/');

  // Copy .nojekyll and CNAME (für gh-pages)
  eleventyConfig.addPassthroughCopy("./src/.nojekyll");
  eleventyConfig.addPassthroughCopy("./src/CNAME");

  // Merge data instead of overriding
  eleventyConfig.setDataDeepMerge(true);

  // Collections
  eleventyConfig.addCollection('sections', async (collection) => {
    return collection.getFilteredByGlob('./src/sections/*.md');
  });

  // Static files
  eleventyConfig.addPassthroughCopy({ './src/static/': '/' });
  eleventyConfig.addPassthroughCopy("./src/posts/**/*.jpg");

      // Ignore directories like node_modules, dist, etc.
    //eleventyConfig.addWatchTarget("src/");

  // TRANSFORM -- Minify HTML Output (nur im Build-Modus)
  if (isProdDeployment) {
    eleventyConfig.addTransform('htmlmin', function(content, outputPath) {
      if (outputPath && outputPath.endsWith('.html')) {
        let minified = htmlmin.minify(content, {
          useShortDoctype: true,
          removeComments: true,
          collapseWhitespace: true
        });
        return minified;
      }
      return content;
    });
  }

  return {
    dir: {
      input: 'src',
      output: '_site',
      data: './_data',
      includes: './_includes',
      layouts: './_layouts'
    },
    templateFormats: ['md', 'njk', '11ty.js'],
    htmlTemplateEngine: 'njk',
    markdownTemplateEngine: 'njk',
    pathPrefix: isPages ? "/" : "/"
  };
}