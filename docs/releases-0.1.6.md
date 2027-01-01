# Mini Token Monitor 0.1.6

Large feature drop: upstream parity for tools, models and quota providers, plus local quota history and value analysis.

## More AI tools (43 tracked)

- New tool tracking: Gemini CLI, Amp, Oh My Pi, OmO Native, Goose, MiniMax Code, Jcode, Junie, OpenCodeReview, Augment Code, fx, Prime Agent, Devin (CLI + Desktop)
- Oh My Pi split out of the Pi row; Devin folds its devin-cli / devin-desktop scans onto one brand row

## More model brands recognized

- ERNIE, LongCat, StepFun, NVIDIA Nemotron, Devin/SWE, Thinking Machines (Inkling)
- Kimi bare k2/k3 ids, Qwen qmodel, Muse Wonder/Glimmer/Image/Voice
- Model rows auto-merge across channel spellings (openrouter/claude-sonnet-4.5-20250929 ≡ claude-sonnet-4.5)

## More quota providers (29 total)

- New: Hermes (automatic), Muse (automatic via muse CLI), Gemini (web cookie), StepFun (token), Vercel AI Gateway (API key)

## Local quota history

- One sample per account per hour, kept 14 days, never leaves the machine
- Sparkline plus a depletion ETA in every quota row with enough history

## Subscriptions

- Share captions now include the best ROI line: plan price vs API-equivalent usage this month

## Fixes

- OpenCode subagent sessions (parent_id) are tagged and folded next to their parent
- Share card brand mark is the app's M, not the old sigma
- Share card states the real tool and provider counts (43 tools · 29 quota providers), local-first
