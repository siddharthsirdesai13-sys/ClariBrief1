# ClariBrief

**Turn unclear client requests into clear, actionable project briefs.**

<https://claribrief.ai.studio>

ClariBrief is a project-briefing tool intended to help users clarify a client request before work begins. The live application is published at the link above.

> **Repository note:** The source files currently stored in this repository are a browser-based HTML, CSS and JavaScript implementation. The live deployment could contain newer functionality or a different technology stack; those details have not been independently verified from the deployment. This README describes the checked-in source accurately and links to the live application.

## Live application

- **Website:** https://claribrief.ai.studio
- **GitHub repository:** https://github.com/siddharthsirdesai13-sys/ClariBrief1

## Features in the checked-in source

- Reviews a pasted client project request.
- Classifies details as **confirmed**, **unclear** or **missing**.
- Highlights vague wording and retains the original wording for context.
- Creates an editable project brief.
- Builds a deliverables checklist.
- Suggests prioritised follow-up questions.

The analysis in the checked-in source uses fixed JavaScript rules in the browser. Do not assume that this describes every capability of the current live deployment.

## Technology in this repository

- **HTML5** — page structure
- **CSS3** — styling and responsive layout
- **Vanilla JavaScript** — request analysis and interface interactions

The checked-in implementation has no package installation or build step.

## Run the checked-in version locally

1. Clone the repository:
   ```bash
   git clone https://github.com/siddharthsirdesai13-sys/ClariBrief1.git
   ```
2. Open the project folder.
3. Open `index.html` in a modern web browser.

## Repository structure

```
ClariBrief1/
├── index.html
├── README.md
├── CHANGELOG.md
├── .gitignore
└── src/
    ├── analyzer.js
    ├── app.js
    └── styles.css
```

## Privacy and limitations

The checked-in browser implementation performs its request analysis locally and does not send the pasted request to a ClariBrief backend. Rule-based results may miss context or classify wording incorrectly, so review the generated brief and confirm important requirements with the client.

The live deployment's current backend, AI integrations, environment variables, and exact feature set have not been verified from the supplied documentation. No API keys or secrets should be committed to this repository.

## Contributing

For proposed changes, open an issue or submit a pull request with a clear description of the change.

## License

No license has been added yet. Until a license is selected by the project owner, the repository should not be treated as having an open-source reuse license.
Topics: client-brief, requirements-analysis, productivity, project-management, web-app, claribrief