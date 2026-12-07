# ClariBrief

**Turn unclear client requests into clear, actionable project briefs.**

ClariBrief helps freelancers, agencies, designers, developers and student teams review a client's project request before work begins.

## What it does

- Separates details into **confirmed**, **unclear** and **missing**.
- Highlights vague wording and preserves the client's original wording.
- Creates an editable project brief using confirmed details.
- Builds a deliverables checklist.
- Suggests prioritised follow-up questions.
- Lets users copy the brief and questions for follow-up.

## How to run

ClariBrief is a static browser-based website. No package installation or build step is required.

1. Download or clone this repository.
2. Open `index.html` in a modern web browser.
3. Paste a client request and select **Analyze request**.

You can also publish the repository with GitHub Pages by selecting the `main` branch and the root folder in the repository's Pages settings.

## Project structure

```
ClariBrief1/
├── index.html
├── README.md
├── .gitignore
└── src/
    ├── analyzer.js
    ├── app.js
    └── styles.css
```

## Technology

- HTML5 — page structure
- CSS3 — responsive layout and styling
- Vanilla JavaScript — request analysis and interface interactions

The current implementation performs its analysis locally in the browser using fixed JavaScript rules. It does not call an AI model or an external backend service. Google Fonts is linked for the Inter typeface; the system font stack remains available as a fallback.

## Privacy and limitations

The current app processes the pasted request in the browser. It does not submit the request to a ClariBrief server. Its rule-based analysis can miss context or misclassify wording, so users should review the generated brief and confirm important requirements with the client.

## Live project

- Website: https://claribrief.ai.studio
- Repository: https://github.com/siddharthsirdesai13-sys/ClariBrief1

## Project goal

Help people clarify scope, deliverables, responsibilities, timelines and budget before starting a project—reducing misunderstandings between clients and service providers.
