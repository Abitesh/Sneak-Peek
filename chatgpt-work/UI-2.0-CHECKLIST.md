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
