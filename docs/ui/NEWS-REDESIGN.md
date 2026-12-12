# MRLC Newsroom redesign

Build target: the existing LMS shell and its editorial design direction, adapted to news discovery and classroom reading.

## Reference lock and decision ledger

| Decision | Reference | Bounded role |
| --- | --- | --- |
| White publication canvas, serif story headings and article text, sans-serif controls | Monocle, Refero style `01655bce-6b25-4a67-81a5-b204d1e75e83` | Primary style. Georgia is its documented Plantin substitute; actions and navigation use the current LMS theme. |
| Square surfaces, structural rules, no card shadows | Nofilter.space, style `d2639b27-614d-45cf-b048-6bb76e67159e` | Section framing only; it does not override Monocle's typography. |
| Lead story alongside compact briefing, then archive | Washington Post, screen `ecb72678-40f8-4648-a892-b73939c3c3d4` | Story hierarchy; no copied branding, trending claims or popularity rankings. |
| Compact source/date metadata and persistent view choices | Matter, screen `6bbceb08-8d22-494f-afaa-9c739df47a6a` | Feed controls and scanning behavior. |
| Brief entrance of the first story section | Existing ReactBits AnimatedContent | 14px / 450ms reveal within the application scroll container; existing reduced-motion fallback. |
| Publisher images and graceful image failures | Source data and Refero imagery guidance | Use the publisher’s original image. Small thumbnails sit beside headlines and unavailable images collapse. No generated depictions of news events. |
| Text sizing, dictionary selection, homework handoff | Existing MRLC learning workflow | Learning tools beside article text, with compact mobile controls. |

NEON Rated was also reviewed and rejected as the foundation: cinematic full-bleed media and theatrical type would obscure the school feed's source context.

## Behavior

Topic, submitted search, and grid/list view are encoded in the URL. Returning from an article restores those choices. Draft search text cannot change pagination until submitted. Stale responses are ignored, and appended articles are deduplicated. Full content remains sanitized with DOMPurify; summaries link to the credited original publisher.

## Article imports and reading, December 2026

Newsroom reads up to 30 stories per source on refresh. It uses articles and photos supplied by the feed first. When text or a photo is missing, the server queues the publisher page for extraction. Opening a story can also start an import or join one in progress. The database stores cleaned article HTML and image URLs. Images load directly from publishers without sending the LMS address as a referrer.

“Read in Newsroom” means full text is stored. “Open story” can still fetch text. “Read summary” is used for feed-only sources without an article body. Newsroom keeps the original link and credits on every story. [BBC’s published instructions](https://www.bbc.com/robots.txt) rule out page crawling, so BBC Burmese uses the text and thumbnail supplied in its RSS feed. Unavailable, restricted and paywalled articles retain a summary when available.

The source settings show how many articles have full text at the time the list loads. A successful feed refresh can finish before all page imports complete. Failed feed reads appear on the source row. A later excerpt does not erase a saved article.

The Impeccable review identified crowded Myanmar headlines, oversized empty image panels and repeated source labels. The updated layout gives Myanmar script more line spacing. [The New York Times on Mobbin](https://mobbin.com/screens/5ec9e290-658d-41f3-8694-f45c1dcfdf51?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) and [Patreon on Refero](https://refero.design/pages/d503c7cc-f73b-4047-b316-345621fedf14) informed the reader’s headline, byline and photo sequence. [GetYourGuide on Mobbin](https://mobbin.com/screens/7771ec75-2458-4381-9cbe-f0cb87d4b027?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) informed the compact thumbnail layout.

## Verification

Run `node --import tsx --test tests/unit/news*.test.ts` for feed parsing, extraction, refresh and retention. Run `npx playwright test tests/e2e/news.spec.ts` against the local app for desktop and mobile reading, dark mode, accessibility, navigation, image handling and source settings.

The December check also used an isolated local PostgreSQL database and the LMS reader in Edge. Live BBC Burmese thumbnails and ScienceDaily article text and images rendered. Reimporting a summary preserved the body. Disabling the source made the direct article URL return 404.
