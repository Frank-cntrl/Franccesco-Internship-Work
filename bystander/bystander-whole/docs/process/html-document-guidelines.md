# HTML Document Generation Guidelines

When generating architecture, decision, or review documents as HTML:

## Layout & Typography
- Max content width of 720px, centered on page
- Use a system font stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
- Body text: 17px, line-height 1.6, color #2d2d2d on #fafafa background
- Paragraphs: margin-bottom 1.2em — give the text room to breathe
- Never use walls of text. Break any paragraph longer than 4-5 sentences into smaller chunks

## Hierarchy & Navigation
- Include a sticky table of contents at the top with anchor links to every H2
- H1: document title only, once
- H2: major sections — add a subtle top border and generous top margin (3em) to visually separate sections
- H3: subsections — use sparingly, prefer prose over deep nesting
- Add a "TL;DR" or "Summary" callout box immediately after the title with 3-5 bullet key takeaways

## Scannability
- Use callout boxes (light background + left border) for: decisions made, key risks, open questions
- Bold the first phrase of important paragraphs as a lead-in (not entire sentences)
- Use tables for any comparison of options — columns: Option, Pros, Cons, Recommendation
- Keep table cells concise (1-2 sentences max)

## Flowcharts & Diagrams
- Use Mermaid.js for all diagrams (include the CDN script tag)
- Place diagrams immediately after the paragraph that references them, not in an appendix
- Add a caption below each diagram in italic text
- Prefer top-down (`graph TD`) for decision flows, sequence diagrams for interactions between systems

## Code & Technical Details
- Use syntax-highlighted code blocks (include highlight.js CDN) only for actual code, configs, or API examples
- For architecture concepts, prefer diagrams or prose over pseudocode
- Put detailed technical specs in collapsible `<details><summary>` sections so they don't interrupt the narrative flow

## Tone & Structure
- Use narrative prose for: context, rationale, tradeoff analysis — anywhere the "why" matters
- Use bullets or tables for: requirements lists, constraints, option comparisons, action items — anywhere you're enumerating discrete items
- Never use bullets as a substitute for explaining reasoning. Each bullet should be a complete thought, not a sentence fragment
- Lead each section with the conclusion/decision, then explain the reasoning (inverted pyramid)
- Flag assumptions explicitly with an "Assumption:" prefix in bold
- End the document with a "Next Steps" section containing concrete action items with owners if known

## What NOT to Do
- No raw URLs — hyperlink them with descriptive text
- No placeholder content or lorem ipsum
- Don't embed base64 images — use Mermaid or ASCII where diagrams are needed
