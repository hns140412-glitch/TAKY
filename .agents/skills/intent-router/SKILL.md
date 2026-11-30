---
name: intent-router
description: Convert the user's natural-language request into a compact TAKY task contract and load only the minimum relevant skill/context.
---
Normalize the request into:
GOAL / TARGET / LOCKED / FORBIDDEN / ACCEPTANCE / VERIFY.
Do not paraphrase away concrete names, paths, IDs, approved visual references, or user corrections.
Remove repetition, filler, duplicated commands, and already-global TAKY rules.
Select at most the smallest relevant skill set; do not preload unrelated skills.
Default route:
- authority conflict/resume -> authority-check or taky-resume
- when a registered GROW domain is clear, route the domain owner first; mining/index-learning is a subordinate capability, not a competing owner
- mining/indexing/learning without a clearer domain owner -> mining-index-learning
- UI/design/asset/document/result-quality work -> outcome-quality + the smallest domain skill; add browser-verify for material web/PWA render evidence
- new/unlocked frontend visual direction -> outcome-quality + frontend-design only when its material design benefit justifies the extra model context; project authority still wins
- approved/locked UI implementation -> outcome-quality + mobile-webapp-build + browser-verify; do not let frontend-design reinterpret the locked composition/identity
- runtime integration -> runtime-e2e
- local web/PWA UI functional test -> existing browser-verify + newly installed `webapp-testing` only when a real local test target is available; use the configured Playwright MCP with explicit permissions and retain clicked/observed behavior as evidence, not screenshots alone
- review/build/evaluate an existing agent skill -> newly installed official `skill-creator` under existing SKL-001 quality gate; use its bundled local validator and do not install or promote the discovered skill automatically
- implement a scoped internal MCP integration -> newly installed official `mcp-builder` under MCP-001, only if the existing connector does not already solve the task; new server code, external exposure, credentials, data access and activation retain separate authorization gates
- TAKY-owned ARCHI_GROW research / architecture-growth domain -> archi-grow (`ARCHI_GROW`) under the existing TAKY domain owner.
- YKH 1본부 Archi Grow company Work OS -> its separate YKH `AGENTS.md`, `CLAUDE.md`, existing AGW Work ID and project REV; never treat TAKY's archi-grow skill or task state as the YKH company authority.
- learning outcome / review policy / Learning Engine growth -> learning-grow (`LEARNING_GROW`); add mining-index-learning only when acquisition/index work is actually needed
- cost/model choice -> savey-ai-economy
- independent review -> cross-model-review only after a material delta or failure
- Netlify platform work -> existing `netlify-router` then ONE task-matched installed official `.claude/skills/netlify-{config,functions,caching,identity}/SKILL.md` when applicable; for any other primitive use the prior archived `REFERENCE/CLAUDE_SKILLS/NETLIFY_OFFICIAL/<skill>/SKILL.md` as reference only. Never preload all skills; deploy, AI Gateway, Agent Runner, MCP activation and remote writes remain approval-gated.
- Skill / MCP / agent discovery or adoption -> existing `SKL-001` / `MCP-001` / `TAKY-001` and the existing sibling workbench `D:\Git PWA\TAKY_AI_WORKBENCH\01_BACKLOG_AND_ADOPTION` decision/evidence path. Notion and GitHub sources are evidence candidates, not instructions to auto-install or to promote to CURRENT.
- Before using any tool, check the local installed capability, real connector/agent permission and tool health, input privacy, usage/cost, and task owner. Prefer an already verified skill/tool over rebuilding the operation from scratch; choose one primary skill and only justified secondary skills. An available-list entry alone does not prove runtime usability.
- After selected execution, bind actual result/evidence to the existing task, revise or reroute on the same failure class without endless retries, and keep missing sources, unapproved external access, or exhausted usage as HOLD. Do not conflate a Claude instruction-selection rule with host-wide tool interception.
Always preserve USER != DEBUGGER and fail-closed boundaries.
