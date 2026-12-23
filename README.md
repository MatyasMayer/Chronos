# Chronos

A personal study organiser. Chronos gathers everything about each Subject into one place (lectures, files, links, Notes, Tasks) and ties its dates into a calendar.

It is built for one student per instance: you host your own. It will run as an installable web app on iPhone and Windows.

**Status: design.** There is no app to run yet. Decisions are being made first, on [the map](https://github.com/MatyasMayer/Chronos/issues/1).

## Where things are

| Path | Holds |
| --- | --- |
| [`GLOSSARY.md`](GLOSSARY.md) | What Subject, Task, Event, Import and the other terms mean |
| [`docs/adr/`](docs/adr/) | Decisions and the reasons for them |
| [`prototypes/`](prototypes/) | Throwaway HTML prototypes of the screens, with notes. Open the `.html` files in a browser |
| [`docs/agents/`](docs/agents/) | How agents work in this repo |
| `research/*` branches | Research findings, one per branch, never merged |

## Planned stack

React and TypeScript (Vite), NestJS, PostgreSQL with Prisma, shipped with Docker Compose. The reasons are in [Which tech stack?](https://github.com/MatyasMayer/Chronos/issues/17).
