# UI 2.0 reference checklist

V2-03. The 34 references are named by their titles in the 2026-11-28 Canva export. The launcher owns primary navigation and session selection. Existing workspaces own their data and local drafts. The Electron main process remains authoritative for sessions, documents, preferences, credentials and AI.

| Reference | Production owner and existing integration | Acceptance |
| --- | --- | --- |
| Home (1.png) | Launcher and DesktopShell, recent meetings and start-session callback | Approved branding, recent list, Start, View all |
| Global Search (2.png) | CommandPalette, launcher quick actions, session history and manual chat | Fuzzy matching, keyboard, modal focus and no generation while typing |
| All sessions | SessionHistory, meeting read, title update, delete and PDF export | Complete history, filter, sort, open, rename, copy, export and confirm delete |
| Session detail Summary | MeetingDetails, selected meeting and summary IPC | Shows saved notes and limitations, copies and regenerates |
| Session detail No summary | MeetingDetails summary state | Generate only on explicit click, progress and recoverable error |
| Session detail Transcript | MeetingDetails transcript tab | Actual speakers, timestamps and copy |
| Session detail Usage | MeetingDetails usage tab | Actual saved questions and answers, copy |
| Session detail Follow-up | MeetingDetails draft actions | Generate, copy, tone and regenerate |
| Ask about this meeting | MeetingChatOverlay, meeting-scoped RAG | Centered dialog, stream and cancel within selected meeting |
| Meeting chat Model picker | MeetingModelSelector and ModelChoiceDropdown | Search eligible favorites, switch future request and avoid clipping |
| Identity Resume & Job Description | ProfileIntelligenceSettings identity, existing resume and JD handlers | Upload, replace, remove, progress and errors |
| Profile | ProfileIntelligenceSettings insights | Extracted skills, education, projects and empty state |
| Projects | ProjectsPanel and existing project manager | Real indexed sources, add, edit, refresh, diagram and confirm deletion |
| My Files Knowledge library | MyFilesPanel in Profile workspace | Same stored files, categories, query, progress, preview and actions |
| Practice & Review | PracticePanel existing drafts and saved meetings | Start text practice, reopen draft and saved meeting review |
| Role Insight | RoleInsightPanel, job-description context | Empty, explicit generation, progress and retry |
| Company Intel | ProfileIntelligenceSettings company | Existing authorized research, sources and errors |
| Cover Letter | ProfileIntelligenceSettings cover letter | Existing inputs, generated draft, editable preview and copy |
| Tavily Search | ProfileIntelligenceSettings Tavily | Mask, save, reveal and test where supported |
| Modes & Session | SessionControlsPage, session preferences, mode, language, model and retention APIs | Draft apply/reset, offline example and existing mode management |
| Settings General | SettingsOverlay general | Launch, ambient chat and language with existing preference ownership |
| Appearance | SettingsOverlay appearance | Theme, interface style, size and reduced motion |
| AI Providers | AIProvidersSettings and registry | Configured models, provider status and local/gateway links |
| Provider configuration Gemini | AIProvidersSettings reusable card | Credentials, explicit connection test, discovery and three ordered favorites |
| Audio | SettingsOverlay audio | Configuration and explicit audio tests |
| Privacy & Storage | SettingsOverlay privacy and existing retention/local processing controls | Persistence, no startup capture, genuine permissions |
| Intelligence | IntelligenceSettings | Current toggles and existing scoped intelligence tools |
| Skills | SkillsSettings | Install, show actual list, refresh and error |
| Calendar | SettingsOverlay calendar | Connect, display real calendar data and refresh |
| Keyboard shortcuts | SettingsOverlay keybinds | Edit, restore defaults and surface conflicts |
| Devices & Integrations | PhoneMirrorSettings and extension integration | Pairing and browser context settings |
| Setup & Help | HelpSettings | Permission, audio, provider and help navigation |
| About & Updates | AboutSection | Actual version, check updates and feedback links |
| Rating & Feedback | ReviewModal and ReviewPromptHost | Star selection, submit, dismiss and persist opt-out |

Standalone AI chat uses GlobalChatOverlay and existing global RAG. Active live-session overlay is excluded.

## WORK-0098 follow-up

| Area | macOS desktop evidence |
| --- | --- |
| Home and dock | SNEAK PEEK title, logo click and hover, START SESSION geometry, hover exit after click, back and forward. |
| Global Search | Documents-only content query carries into My Files. Transcript-only term finds a saved session with an excerpt. |
| Saved meeting and dialogs | Summary, Transcript, Usage, centered meeting search, model picker, file preview and remove confirmation captured. |
| My Files | Synthetic upload, extracted text and Ready state. Installed Ollama embedder returned an in-scope semantic hit and rejected the same query with the file out of scope. |
| Modes and Settings | Exact preview bullet counts, draft navigation, Reset, save confirmation, retention and Auto Answer persisted on relaunch. Obsolete custom-mode link and About notice removed. |

[WORK-0098 report](../scripts/audit/work-0098-desktop-follow-up.md). Open checks from WORK-0097 remain unless specifically exercised in this follow-up.

## WORK-0097 implementation and verification

The desktop smoke exercised the production launcher, compiled Electron main, real preload and disposable SQLite storage. The Canva connector confirmed the design identity and 34 pages. All exported states were reviewed. The supplied text attachment contains the Master Specification. A separate Version 7 text attachment was unavailable, so its meeting changes were interpreted from the supplied request and exported meeting dialog and picker states.

| References | Evidence at this checkpoint |
| --- | --- |
| Home, Global Search, All sessions | New shell and dock with a saved SQLite meeting. Captured Home, palette and Sessions. Escape restored search focus. The dock reached the specified five scales around the center icon with no center shift. Full keyboard and date/type/sort verification is outstanding. |
| Summary, No summary, Transcript, Usage, Follow-up | Shared production details in the new shell. No-summary, transcript and usage captured. Existing summary, evidence and follow-up actions retained. Regeneration, completed follow-up state and evidence flows need desktop tests. |
| Ask about this meeting, Meeting chat model picker | Centered chat and searchable favorites tested with the provider unavailable and the favorites list empty. No successful live-model generation or provider selection in the disposable profile. |
| Identity, Profile, Projects, My Files, Practice & Review, Role Insight, Company Intel, Cover Letter, Tavily Search | All nine destinations opened and captured. Existing content and actions embedded. Synthetic upload and stored-text preview passed. Embeddings did not run under the Mac's memory guard, which produced the indexing failure state. Layouts still retain legacy internal styling. Existing API-backed actions need credentialed verification. |
| Modes & Session | Main and advanced controls with local preview. Draft, Reset and Apply verified against the existing store. Favorites and languages use native selects in this workspace. The meeting picker remains searchable. Apply calls existing APIs in order and reads committed state after a partial failure. |
| Settings General, Appearance, AI Providers, Gemini configuration, Audio, Privacy & Storage, Intelligence, Skills, Calendar, Keyboard shortcuts, Devices & Integrations, Setup & Help, About & Updates | Ordered destinations opened and captured. Reuses real controls and one cloud provider component. Nested content remains partly legacy. Devices reuses Phone Mirror. Provider data scopes and some privacy settings remain in their original provider tabs. Explicit audio entry tested without activating capture. |
| Rating & Feedback | Compact rating step uses existing submit, dismiss and opt-out handlers. Actual submission and relaunch opt-out are unverified. Subsequent testimonial and confirmation screens retain their original layout. |

The comparison still shows design gaps in the START SESSION artwork crop, detail spacing, Profile and Settings interiors, model and language affordances, and secondary dialogs. The standalone chat was restyled using the global chat flow. Live-session overlay changes are excluded. The App's active overlay route and intelligence, audio, capture, cancellation and provider routing code are retained. Physical capture, successful live AI streaming, Windows, display changes, screen readers, indexing under concurrent navigation and a before/after rendering or resource comparison remain open.

A second launch confirmed persistence of the saved meeting, imported file and applied answer length. The final empty model menu was measured six pixels above its trigger within the viewport.
