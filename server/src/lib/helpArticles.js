// ⚠️ SYNCED COPY — the real source of truth is /src/lib/helpArticles.js
// (frontend). This file exists ONLY because Railway's EVL service has its
// root directory set to server/, so a build there can't see anything
// outside it — a plain relative import reaching into the top-level src/
// worked in local dev (same checkout) but crashed production on boot with
// "Cannot find module" the one time it was tried (see git history around
// the GigWorks Assistant's find_help_article tool). If you edit the real
// src/lib/helpArticles.js, copy the change here too, or the Assistant's
// answers will silently drift out of sync with what HelpPage.jsx shows.
//
// Content for the in-app Help Center (src/pages/HelpPage.jsx). Plain data,
// not markdown — rendered by HelpArticleContent.jsx's small block renderer.
// Every UI label quoted here (button text, tab names, field names) should
// match the real app exactly, since these are meant to be followed
// step-by-step — if a button gets renamed, this needs updating too.
//
// Block shapes:
//   { type: 'p', text }       — a paragraph
//   { type: 'h', text }       — a subheading within the article
//   { type: 'steps', items }  — a numbered list (an ordered sequence)
//   { type: 'list', items }   — a bulleted list (unordered facts/options)
//   { type: 'tip', text }     — a positive callout (a shortcut, a good default)
//   { type: 'note', text }    — a caveat/gate to be aware of (permissions,
//                                what has to happen first, a limitation)
//   { type: 'image', src, alt, caption? } — a real screenshot of the app,
//                                served from public/help/ (see HelpArticleContent.jsx)

export const HELP_CATEGORIES = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    articles: [
      {
        id: 'welcome',
        title: 'Welcome to GigWorks',
        summary: 'The big picture — how Bookings, Events, and the day-of tools fit together.',
        blocks: [
          { type: 'p', text: "GigWorks is built around one core idea: a gig starts as a sales conversation and ends as a staffed, logistics-heavy event, and those are genuinely two different modes of work. The app splits them into two entities — Bookings and Events — that hand off to each other." },
          { type: 'h', text: 'The path a gig takes' },
          { type: 'steps', items: [
            "Someone inquires (through your Booking Link, or a link you send them) — see Get Inquiries Flowing In.",
            'You review the inquiry and turn it into a Booking — your sales pipeline record.',
            'You send a Proposal, then a Contract for e-signature.',
            'Once both sides sign, GigWorks automatically converts the Booking into an Event — no button to click.',
            "From there it's all operational: build the roster, send invoices, build the stage plot and set list, and run the day of.",
          ] },
          { type: 'p', text: "You don't have to start every gig this way — the \"+ Add Event\" button lets you create an Event directly for a walk-in gig with no sales pipeline at all." },
          { type: 'tip', text: "New here? Read Bookings vs. Events, Explained next — it's the one mental model that makes the rest of the app click." },
        ],
      },
      {
        id: 'gigworks-assistant-training',
        title: 'Learn GigWorks with the Assistant',
        summary: 'Use proactive, guided lessons that remember your progress and match your access.',
        blocks: [
          { type: 'p', text: 'GigWorks Assistant is both a work assistant and an in-app trainer. When you have an unfinished lesson, a “Your next GigWorks lesson” card appears near the top of the workspace. It recommends the next useful workflow instead of expecting you to know what to learn first.' },
          { type: 'h', text: 'Start or resume a lesson' },
          { type: 'steps', items: [
            'Choose “Start lesson” on the recommendation card, or open GigWorks Assistant and select Learn.',
            'Open the current step to work in the real part of GigWorks, or choose “Ask Assistant” for a plain-language explanation.',
            'Choose “Mark complete & continue” only after you understand or finish the step.',
            'Leave whenever you need to. Your completed steps are saved to your user profile and resume on another signed-in device.',
          ] },
          { type: 'p', text: 'The Learn tab shows setup, data migration, booking, staffing, invoicing, contractor payment, and day-of preparation guides. You only see lessons for areas your account permissions allow you to use.' },
          { type: 'h', text: 'Chat, Learn, and Activity' },
          { type: 'list', items: [
            'Chat — ask questions about your work, request instructions, or prepare supported changes. GigWorks asks for confirmation before it changes records.',
            'Learn — follow short, ordered workflows with saved progress and direct links to the correct screens and Help articles.',
            'Activity — review the confirmed changes the Assistant has made for the account.',
          ] },
          { type: 'tip', text: 'Busy right now? Choose “Remind me next week.” The lesson is not lost, and GigWorks will offer it again after seven days.' },
          { type: 'note', text: 'Training progress belongs to the signed-in user, not the entire company. Teammates can learn at their own pace without changing one another’s completion status.' },
        ],
      },
      {
        id: 'migration-center',
        title: 'Migrate your data into GigWorks',
        summary: 'A safe, preview-first walkthrough for PandaDoc, Google Calendar, and client CSV files.',
        blocks: [
          { type: 'p', text: 'Migration Center brings existing clients and booking history into GigWorks without changing your source system. Keep the original exports until you have reviewed the completed migration and its report.' },
          { type: 'h', text: '1. Choose your source' },
          { type: 'list', items: [
            'PandaDoc — use a contacts CSV plus a Document data or Data analytics CSV to preserve clients and document history.',
            'Google Calendar — connect with read-only Google OAuth for direct selection, or use the calendar .ics file; add a client CSV when you also have a separate client list.',
            'Client list only — use a CSV when you only need to bring over contact records.',
          ] },
          { type: 'h', text: '2. Export the files' },
          { type: 'steps', items: [
            'For PandaDoc contacts, ask PandaDoc Support for your workspace contact export. In PandaDoc Reports, export Document data or Data analytics as CSV.',
            'For Google Calendar, choose Connect Google Calendar in Migration Center and approve read-only access. If you prefer a file, open Google Calendar Settings → Import & export → Export, then locate the .ics file inside the ZIP.',
            'For another client system, export a CSV with first name, last name, email, phone, and notes whenever those fields are available.',
            'Save an untouched copy of every export. Do not delete the source data yet.',
          ] },
          { type: 'note', text: 'Google OAuth is read-only: GigWorks cannot edit or delete Google events. If using a file instead, upload the extracted .ics rather than the ZIP. Original signed PandaDoc PDFs are not imported in this phase.' },
          { type: 'h', text: '3. Upload and preview' },
          { type: 'steps', items: [
            'Open Import Data to enter the Migration Center.',
            'Choose PandaDoc, Google Calendar, or Client list.',
            'Give the migration a recognizable name and attach the available files.',
            'Choose “Preview migration.” Nothing is added to GigWorks during preview.',
          ] },
          { type: 'h', text: '4. Review client matches' },
          { type: 'p', text: 'GigWorks automatically links a client only when the email address or phone number is an exact match. A matching name alone is never enough to merge records.' },
          { type: 'steps', items: [
            'Read the summary and every warning.',
            'For each possible client match, choose the correct existing client, create a new client, or skip that row.',
            'Resolve every required match before continuing. The confirmation button remains unavailable while a decision is still needed.',
          ] },
          { type: 'h', text: '5. Check booking history' },
          { type: 'list', items: [
            'Every separate Google Calendar event remains a separate booking, even when one client has many events.',
            'Every separate PandaDoc document remains a separate booking with its available status, dates, amount, currency, source ID, and original link.',
            'Past calendar events and completed source records go to Completed Bookings. Upcoming or open records stay in the active workflow.',
          ] },
          { type: 'h', text: '6. Confirm and verify' },
          { type: 'steps', items: [
            'When the preview is correct and all matches are resolved, choose “Confirm and import.”',
            'Wait for the completion summary, then choose “Download migration report.” Keep this CSV with your source exports.',
            'Open Clients and Bookings and spot-check several records, including a client with multiple separate bookings and at least one past event.',
          ] },
          { type: 'tip', text: 'If the preview does not look right, stop there and correct the source file. Preview does not write any records, so you can safely try again.' },
          { type: 'note', text: 'Recurring calendar rules, ZIP/PDF ingestion, and one-click batch undo are not currently supported. Source IDs help GigWorks recognize a repeated import; files without stable source IDs may need extra duplicate review.' },
        ],
      },
      {
        id: 'setup',
        title: 'Set up your business',
        summary: 'The one-time setup in Settings before you start booking gigs.',
        blocks: [
          { type: 'p', text: 'Settings has a few tabs — most are things you\'ll set once and rarely touch again.' },
          { type: 'list', items: [
            'User Info — your own name, phone, and password.',
            'Business Info — your business name and branding, used as letterhead on proposals, contracts, and invoices.',
            'Custom Fields — the statuses you track contractors and bookings by (see Track Who\'s Confirmed for how these work).',
            'Templates — default content reused across new proposals and contracts.',
            'Users, Billing, Booking Link, and Email Domain — visible to account owners/admins only.',
          ] },
          { type: 'note', text: 'Users, Billing, Booking Link, and Email Domain only appear if you\'re an owner or admin on the account.' },
          { type: 'p', text: "Two of these are worth doing before your first real booking: connect Stripe under Billing (see Connect Stripe) so you can actually collect invoice payments, and set up your evergreen Booking Link under Booking Link (see Get Inquiries Flowing In) so inquiries can start coming in from your own website." },
        ],
      },
      {
        id: 'bookings-vs-events',
        title: 'Bookings vs. Events, explained',
        summary: 'The one distinction that makes the rest of the app make sense.',
        blocks: [
          { type: 'p', text: 'A Booking is the sales-pipeline stage — everything from a first inquiry through a signed contract. An Event is the operational stage — staffing, the stage plot, the set list, invoicing, and everything that happens the day of the gig. They\'re separate records, and one normally becomes the other.' },
          { type: 'h', text: 'How a Booking becomes an Event' },
          { type: 'list', items: [
            'Automatically, the moment a contract is signed by both sides — no button to click.',
            'Manually, any time, via the "Create Event →" button on a Booking\'s row on the Bookings page.',
          ] },
          { type: 'p', text: 'Once a Booking has become an Event, its own page turns read-only-ish and shows a "Converted to an event." banner with a "View Event" link — the Event is now where the real work happens.' },
          { type: 'image', src: '/help/bookings-list-converted.png', alt: 'The Bookings list showing a converted booking with a link to its Event', caption: 'A converted booking on the Bookings list — its Event column links straight to the Event it became.' },
          { type: 'tip', text: 'Skipping the sales pipeline entirely is fine — "+ Add Event" on the Events page creates one with no Booking behind it at all, useful for a walk-in or word-of-mouth gig.' },
        ],
      },
    ],
  },
  {
    id: 'roster',
    title: 'Your Roster',
    articles: [
      {
        id: 'add-contractor',
        title: 'Add a contractor',
        summary: 'Building out your musician roster with pricing tiers.',
        blocks: [
          { type: 'p', text: 'The Contractors page is your full roster — every musician, DJ, or vendor you book out, independent of any one event.' },
          { type: 'image', src: '/help/contractors-list.png', alt: 'The Contractors list, showing name, email, category, role, last contact, and price columns for each roster member' },
          { type: 'steps', items: [
            'Go to Contractors and click "+ Add Contractor."',
            'Fill in their name, contact info, instrument/role, and category.',
            'Add one or more pricing tiers — a rate for each way you might book them (e.g. a standard rate and an overtime rate).',
          ] },
          { type: 'p', text: "A contractor with more than one pricing tier gets a tier-picker whenever you add them to something — an event's roster, or a proposal/contract line item — so the right rate always gets used." },
          { type: 'image', src: '/help/contractor-modal.png', alt: 'The Add/Edit Contractor form, showing name/contact fields, the gig calendar link card, category, and pricing tiers' },
          { type: 'note', text: "Deleting a contractor doesn't touch anything already added to a past event, proposal, or contract — those keep whatever was true when they were added." },
        ],
      },
      {
        id: 'ensembles',
        title: 'Group contractors into an Ensemble',
        summary: 'Stop re-adding the same quartet to the roster one person at a time.',
        blocks: [
          { type: 'p', text: 'An Ensemble is a saved lineup — like "String Quartet" or "Wedding Trio" — that you build once on the Offerings page and reuse everywhere.' },
          { type: 'steps', items: [
            'Go to Offerings, scroll to the Ensembles section, and click "+ Add Ensemble."',
            'Name it, then add the specific contractors who make it up.',
            'Optionally set a Package Price. Leave it blank and it defaults to the sum of each member\'s own rate; set it and every use of this ensemble is priced at that flat rate instead.',
          ] },
          { type: 'image', src: '/help/ensemble-modal.png', alt: 'The Add Ensemble form, showing a name, a picker with three contractors added as chips, and a package price field' },
          { type: 'h', text: 'Two different ways to use it' },
          { type: 'list', items: [
            "On an event's roster — the \"+ Add Ensemble\" button adds every member as their own roster row, each with their own confirm/decline status.",
            "On a proposal or contract — added as a single priced line item through the offering picker's \"Add Ensemble\" option, shown to the client as the ensemble name plus a bulleted list of each member's instrument (never their name, so a swapped musician never contradicts a signed contract).",
          ] },
          { type: 'tip', text: "This is the fix for rebuilding the same lineup from scratch every gig — save it once, then it's a single click on every future roster or proposal." },
        ],
      },
      {
        id: 'roster-statuses',
        title: "Track who's confirmed",
        summary: 'Statuses, buckets, and what each roster row control does.',
        blocks: [
          { type: 'p', text: "Every contractor on an event's roster has a status — like Emailed, Called, or Confirmed — and every status belongs to one of three buckets: confirmed, tentative, or unavailable. The bucket is what actually drives the roster's color-coding and filtering, not the specific label." },
          { type: 'h', text: 'On each roster row' },
          { type: 'list', items: [
            'A status dropdown for the specific label (only shown when more than one status shares the current bucket).',
            'Three quick bucket buttons — "Confirmed," "Tentative," "Not Avail" — for fast reclassifying without opening the dropdown.',
            'An email-history icon (with an unread badge) and a template picker + "Send Email" button.',
            'A "Pay" button, once the row is in the Confirmed bucket, for logging what you paid that contractor — separate from client invoicing (see Deposits, Partial Payments & Manual Payments).',
          ] },
          { type: 'image', src: '/help/event-roster.png', alt: 'An event roster grouped by category, showing one contractor Confirmed (green) and two Tentative (amber), each with status dropdown, bucket buttons, and price' },
          { type: 'note', text: 'The default statuses (Added, Not Contacted, Emailed, Called, Confirmed, Not Available, Declined) can be renamed, recolored, or added to under Settings → Custom Fields.' },
        ],
      },
      {
        id: 'gig-calendar-link',
        title: 'The gig calendar link',
        summary: "Let contractors confirm or decline their own gigs — no login required.",
        blocks: [
          { type: 'p', text: "Every contractor gets their own bookmarkable link showing exactly their own upcoming gigs — no app account, no login." },
          { type: 'steps', items: [
            "Open the contractor from the Contractors page and find the \"Gig calendar link\" card.",
            '"Copy Link" to hand it to them yourself, or "Email Link" to send it directly (only enabled if they have an email on file).',
            'Two checkboxes — "Confirmed gigs" and "Pending gigs" — control what shows up on their calendar; both are on by default.',
          ] },
          { type: 'image', src: '/help/contractor-calendar-link.png', alt: 'The Gig calendar link card on a contractor\'s edit form, with Copy Link and Email Link buttons and two visibility checkboxes' },
          { type: 'p', text: "Gigs marked unavailable (declined, or marked Not Available) never show on their calendar, regardless of those two checkboxes." },
          { type: 'h', text: 'What the contractor can do' },
          { type: 'p', text: 'Their page shows each upcoming gig with call time, venue (with a map link), pay status, and notes. Anything still in the tentative bucket gets two buttons — "Accept Gig" and "Decline" — and tapping one is the only status change a contractor can make themselves; every other status stays under your control on the roster row.' },
          { type: 'tip', text: 'The page installs like an app (Add to Home Screen) and has a dark "Backstage Mode" toggle — built for checking from a phone backstage, not a desktop.' },
          { type: 'note', text: 'A "↻" button on the same card regenerates the link, which immediately invalidates the old one — use it if a link was shared somewhere it shouldn\'t have been.' },
        ],
      },
    ],
  },
  {
    id: 'pipeline',
    title: 'Clients & the Booking Pipeline',
    articles: [
      {
        id: 'clients-venues',
        title: 'Add clients & venues',
        summary: 'The two other roster-like lists you\'ll build out over time.',
        blocks: [
          { type: 'p', text: 'Clients and Venues work like Contractors — standalone lists you build out as you go, then reference from bookings and events rather than re-typing the same details every time.' },
          { type: 'p', text: 'A new account starts with clear empty states on both lists. Use "+ Add Client" or "+ Add Venue" when you want to build the lists by hand; while editing a booking or event, the searchable Client and Venue fields also let you reuse a saved record without loading the entire list.' },
          { type: 'p', text: 'You rarely need to add a client by hand, though — reviewing an inquiry (see Turn an Inquiry Into a Booking) creates one automatically when no similar client exists. When a possible duplicate is found, GigWorks pauses and lets you compare before linking or creating anyone.' },
          { type: 'p', text: 'Venue works the same way during booking and event entry: choose a saved venue to copy its address/contact details, or keep typing a new venue name and details to save it for reuse.' },
          { type: 'image', src: '/help/clients-page.png', alt: 'The Clients list page, showing a client that was auto-created from a reviewed inquiry' },
        ],
      },
      {
        id: 'inquiries',
        title: 'Get inquiries flowing in',
        summary: 'Two ways for a prospective client to reach you, both landing in the same place.',
        blocks: [
          { type: 'h', text: 'Option 1 — your evergreen Booking Link' },
          { type: 'p', text: 'Set up once under Settings → Booking Link, this is a single link meant to live on your own website as a "Book with us" button. It never expires, and every visitor who fills it out creates a brand-new inquiry.' },
          { type: 'h', text: 'Option 2 — a per-recipient Send Inquiry Link' },
          { type: 'p', text: 'For a specific lead you\'re already talking to. Click "Send Inquiry Link" from the Bookings page (or from inside an already-open Booking), optionally enter their name/email, and click "Generate Link." If you gave an email it\'s sent automatically; either way you get a link with a "Copy" button, valid for 30 days.' },
          { type: 'note', text: 'Sending a per-recipient link from inside an already-open Booking merges their response into that Booking instead of creating a new one — useful for gathering more detail from someone you\'re already talking to.' },
          { type: 'image', src: '/help/send-inquiry-link-modal.png', alt: 'The Send Inquiry Link modal, with a generated link, a Copy button, and an emailed confirmation' },
          { type: 'p', text: "The form itself asks for the client's info, event date/type, venue details, and an optional description — whichever they fill in shows up for you to review next." },
          { type: 'image', src: '/help/public-inquiry-form.png', alt: 'The public inquiry form a prospective client fills out, with fields for their info, event date, and venue' },
        ],
      },
      {
        id: 'review-inquiry',
        title: 'Turn an inquiry into a booking',
        summary: 'Reviewing what came in and applying it.',
        blocks: [
          { type: 'p', text: 'Once someone submits an inquiry, the Bookings page shows a banner — "N new inquiry responses to review" — with a "Review" button per entry.' },
          { type: 'steps', items: [
            'Click Review to see everything they entered, read-only.',
            'If no similar client exists, GigWorks creates a new client automatically and links it to the booking.',
            'If an email, phone number, or similar name may belong to an existing client, compare the inquiry with the suggested records and choose the correct client or "Create a new client."',
            'If the inquiry came from a Booking that already has a client, that relationship is preserved; the response updates the Booking without replacing or duplicating its client.',
            'Click the action button — "Apply — Create Booking" for a new one, or "Apply — Update Booking" if this response came from a link sent out of an already-open booking.',
          ] },
          { type: 'image', src: '/help/inquiry-client-new.png', alt: 'Inquiry Response showing that no similar client was found and a new client will be created automatically', caption: 'No similar client: applying creates and links a new client automatically.' },
          { type: 'image', src: '/help/inquiry-client-compare.png', alt: 'Inquiry Response showing possible existing clients with exact-email and similar-name reasons plus a Create a new client choice', caption: 'Possible match: compare the contact details and choose explicitly before applying.' },
          { type: 'image', src: '/help/inquiry-client-linked.png', alt: 'Inquiry Response showing that the booking is already linked to a client and that relationship will be preserved', caption: 'Already linked: applying updates the Booking and keeps its existing client relationship.' },
          { type: 'note', text: 'GigWorks never merges two client records automatically. The review choice only decides which client the inquiry and Booking should use.' },
        ],
      },
      {
        id: 'proposals',
        title: 'Build and send a proposal',
        summary: 'Turning a booking into a client-ready document with pricing.',
        blocks: [
          { type: 'p', text: 'Open a Booking and go to its Proposal tab. If nothing exists yet, click "Push to Proposal" — it seeds a client-ready document from the booking\'s details and your account\'s default proposal template.' },
          { type: 'h', text: "What's in it" },
          { type: 'list', items: [
            'Your letterhead, the client\'s info, and an event summary.',
            'A Schedule section (only shown if you\'ve added schedule items).',
            'A Pricing section — offerings/ensembles and a deposit (fixed $ or % of total).',
            'An Additional Sections editor for riders/policies, with template save/load.',
          ] },
          { type: 'image', src: '/help/proposal-tab.png', alt: 'A Proposal tab showing an Ensemble line item priced at $850 (listing instruments, not names), a deposit section, and Additional Sections' },
          { type: 'steps', items: [
            'Use "Preview" to see it as the client will.',
            'Click "Send Proposal" — this emails the client a link to respond.',
            'If you handled it outside the app (printed it, handed it over in person), use the "…" menu\'s "Mark as Sent Manually" instead, with a short reason.',
          ] },
          { type: 'h', text: 'What the client sees' },
          { type: 'p', text: 'The same pricing/details, plus two buttons: "Accept Proposal" or "Request Revision" (which requires a note explaining what to change). Either way, they can change their mind afterward via a link on the confirmation screen — and a revision request surfaces back to you as a red banner on both the Bookings list and the Proposal tab.' },
        ],
      },
      {
        id: 'contracts',
        title: 'Contracts & e-signatures',
        summary: 'Locking in terms and getting both sides to sign.',
        blocks: [
          { type: 'note', text: 'The Contract tab needs a proposal with pricing on it first — it\'ll show "Push to Proposal" or "Go to Proposal" until that exists.' },
          { type: 'p', text: 'Once a priced proposal exists, "Move Proposal to Contract" appears. Every sent contract stays available as a frozen record. Before the client signs, Edit & Send New Version creates a separate linked contract; after the client signs, that version is locked and view-only.' },
          { type: 'steps', items: [
            'Fill in the contract title, recipient, pricing, and terms.',
            'Click "Send Contract for Signature."',
          ] },
          { type: 'p', text: 'This generates two separate one-time signing links — one for the client, one for you — so you can countersign from your phone without needing to be logged in. The Contract tab tracks status as it happens: Waiting on signatures → Client signed — your turn to countersign (or You\'ve signed — waiting on the client, if you sign first) → Fully signed by both parties.' },
          { type: 'image', src: '/help/contract-tab-sent.png', alt: 'A Contract tab right after sending, showing "Waiting on signatures," copyable Client and Your links, a Terms box, and an in-app Your Signature card' },
          { type: 'h', text: 'Signing' },
          { type: 'p', text: 'Both sides sign on the same kind of page: type your full legal name, draw your signature, and click "Sign Contract." You (the owner) can also sign right inside the app on the Contract tab itself — in either order, whether the client has signed yet or not — instead of using the emailed link.' },
          { type: 'image', src: '/help/contract-sign-client-view.png', alt: 'The public contract signing page as the client sees it, with the full contract document and a Sign Here canvas' },
          { type: 'tip', text: 'An Electronic Signature Consent clause (citing the U.S. E-SIGN Act) is added to every new contract automatically — you don\'t need to write your own.' },
          { type: 'p', text: 'The moment both signatures are in, the Booking converts into an Event automatically, and the Contract tab shows a "View Event →" button plus a shortcut straight to invoicing.' },
          { type: 'image', src: '/help/contract-fully-signed.png', alt: 'A Contract tab showing "Fully signed by both parties," both signatures side by side, and a "Continue to Invoicing" button' },
        ],
      },
    ],
  },
  {
    id: 'offerings',
    title: 'Offerings & Pricing',
    articles: [
      {
        id: 'offerings-basics',
        title: 'Offerings: Flat Price vs. Per Unit',
        summary: 'Your reusable catalog of services and packages.',
        blocks: [
          { type: 'p', text: 'An Offering is a saved catalog item you can drop onto any proposal, contract, or invoice instead of typing the same line item from scratch every time. Manage them from the Offerings page.' },
          { type: 'h', text: 'Two pricing types' },
          { type: 'list', items: [
            'Flat Price — a flat amount.',
            'Per Unit — a unit count × a rate per unit (e.g. hours, guests), with the total computed automatically as you type.',
          ] },
          { type: 'image', src: '/help/offerings-page.png', alt: 'The Services & Packages page, listing saved Flat Price and Per Unit offerings with their values, plus the Ensembles section below' },
          { type: 'note', text: "Editing a saved Offering later never changes copies of it already sitting on a proposal, contract, or invoice — each copy is independent from the moment it's added." },
        ],
      },
      {
        id: 'adding-offerings',
        title: 'Adding pricing to a document',
        summary: 'The offering picker, and its four ways to add a line item.',
        blocks: [
          { type: 'p', text: 'Wherever you see "+ Add Offering" — on a Proposal, Contract, or Invoice — it opens the same picker with four options:' },
          { type: 'list', items: [
            'Pick an existing Offering from your saved catalog.',
            'Add a one-off "+ One-time item" — just a name and amount, never saved to the catalog.',
            'Create a brand-new Offering on the spot, which both adds it here and saves it to your catalog for next time.',
            'Add an Ensemble (proposals and contracts only) — see Group Contractors Into an Ensemble.',
          ] },
        ],
      },
    ],
  },
  {
    id: 'invoicing',
    title: 'Invoicing & Getting Paid',
    articles: [
      {
        id: 'connect-stripe',
        title: 'Connect Stripe',
        summary: 'One-time setup so invoices can actually collect payment.',
        blocks: [
          { type: 'p', text: 'GigWorks uses Stripe Connect — payments go directly into your own bank account, GigWorks never touches the money.' },
          { type: 'steps', items: [
            'Go to Settings → Client Payments (owners/admins only).',
            'Click "Connect Stripe" and complete Stripe\'s hosted onboarding.',
            'Come back and the button will read "Finish Onboarding" if anything\'s left, or you can click "Edit Stripe Details" once fully connected.',
          ] },
          { type: 'note', text: 'Online payment needs Client Payments to show Connected — a status of Onboarding Incomplete means Stripe still needs more information from you. Until then you can send invoices with Accept Payment turned off.' },
          { type: 'image', src: '/help/settings-billing.png', alt: 'Settings → Client Payments, showing a Stripe Status badge reading "Not Connected" and a Connect Stripe button' },
        ],
      },
      {
        id: 'create-invoice',
        title: 'Create and send an invoice',
        summary: 'From a signed contract to money in the bank.',
        blocks: [
          { type: 'note', text: "Invoicing is locked until the booking's contract is fully signed by both sides — the Invoices tab will point you back to the Contract tab until then." },
          { type: 'p', text: 'Once unlocked, set your deposit (fixed $ or % of total, with a due date and a "Deposit paid" checkbox), then use whichever quick-create button fits:' },
          { type: 'list', items: [
            'Create Full Invoice — the whole grand total (before anything else has been invoiced).',
            'Create Deposit Invoice — pre-fills the deposit amount.',
            'Create Final Invoice — pre-fills whatever balance is left, once something\'s already been invoiced.',
          ] },
          { type: 'p', text: "Each one jumps you into the invoice composer: invoice number, recipient, due date, line items, a memo, and an \"Accept Payment\" checkbox. Leave that checked to let the client pay online via Stripe; turn it off if this invoice is being paid outside GigWorks, and it sends as a document only." },
          { type: 'image', src: '/help/invoice-composer.png', alt: 'The invoice composer, pre-filled with an Ensemble line item, recipient info, and an Accept Payment checkbox' },
          { type: 'steps', items: [
            '"Save Draft" to keep working on it — the client can\'t see it yet.',
            '"Send Invoice" to lock it and email the client a payment link.',
          ] },
          { type: 'p', text: "The client's payment page shows what's owed and a \"Pay $[amount] Now\" button that redirects to Stripe's own secure checkout. The moment payment succeeds, the invoice flips to Paid automatically — no manual step on your end." },
        ],
      },
      {
        id: 'manual-payments',
        title: 'Deposits, partial payments & manual payments',
        summary: 'Recording money that didn\'t come through Stripe.',
        blocks: [
          { type: 'p', text: "Not every payment goes through Stripe — a check, cash, or a card run outside the app all still need to be logged. On any invoice you can:" },
          { type: 'list', items: [
            '"Record Payment" — enter the amount received this time (not the running total), with date, method (ACH, Check, Credit/Debit Card, Cash, Wire, Other) and a memo. Anything less than the balance leaves the invoice partially paid.',
            '"Mark Open" — reverts a paid/partial invoice back to sent, if you need to undo.',
            '"Void" — kills a sent/partial invoice without deleting the record.',
            '"Send Receipt" — appears once paid, for emailing the client a receipt.',
          ] },
          { type: 'image', src: '/help/invoice-history.png', alt: 'An Invoice History card showing a Draft invoice for $850, with Edit, Send, Download, Mark Open and payment buttons' },
          { type: 'tip', text: "The same Accept Payment flow, retitled \"Pay Contractor,\" is what the roster row's \"Pay\" button uses — that's a separate, informal log of what you paid a contractor (Zelle, cash, check), with no Stripe involved at all." },
        ],
      },
    ],
  },
  {
    id: 'financials',
    title: 'Financials',
    articles: [
      {
        id: 'financials-overview',
        title: 'Understand your Financials page',
        summary: 'The three sections — Overview, Payments, and Reports — and what each card means.',
        blocks: [
          { type: 'p', text: 'The Financials page shows what\'s come in, what\'s gone out, what\'s still owed, and which bookings are profitable. It\'s split into three sections along the top: Overview, Payments, and Reports.' },
          { type: 'h', text: 'Overview' },
          { type: 'list', items: [
            '"Money already received and spent" — Money received, Money spent, and the Difference between them, for the selected date range.',
            '"Money expected in the next 30 days" — a planning estimate of what\'s likely to come in from clients and go out to contractors. These amounts haven\'t necessarily been paid yet.',
            '"Still outstanding" — what customers still owe you, and what you still owe contractors, right now.',
            '"Contractors still to pay" and "Estimated profit by booking," side by side.',
          ] },
          { type: 'note', text: "A booking's estimated profit only shows once every contractor cost on it is complete — until then it reads \"Costs incomplete\" with a link straight to the event to finish entering rates." },
          { type: 'h', text: 'Reports' },
          { type: 'p', text: 'Reports has two tabs — "Who owes you" (an aging breakdown of open client balances) and "Who you owe" (unpaid contractor assignments, most urgent first) — both searchable, sortable, and exportable as CSV or PDF.' },
          { type: 'p', text: 'A shared date range (From/To, or the This year / Last 12 months / All time buttons) filters Overview and Reports together. Payments has its own search and filters instead — see Record Money Paid Out.' },
          { type: 'note', text: "On the Agency plan, use the same managed-group switcher you use elsewhere in the app to scope the whole Financials page to one group instead of the entire account." },
        ],
      },
      {
        id: 'record-expenses',
        title: 'Record money paid out',
        summary: 'Logging an expense — and why customer payments work differently.',
        blocks: [
          { type: 'note', text: "This is for money you paid out, not money a customer paid you. Record a customer payment from the booking's Invoices tab instead (see Deposits, Partial Payments & Manual Payments), so the invoice balance and payment history stay in sync." },
          { type: 'p', text: 'From the Payments section, click "+ Add money paid out."' },
          { type: 'steps', items: [
            'Fill in the three essentials: what it was for, how much, and when it was paid.',
            'Open "Optional details" for a category, payment method, who you paid, and a receipt (PDF or image, up to 10MB) — the receipt can also be added later.',
            'Optionally attach the expense to a Booking, Event, or Contractor so it shows up in that record too.',
            'Click "Add payment."',
          ] },
          { type: 'note', text: "Once recorded, a payment can't be edited. If it's wrong, undo it from Payment History instead — the original stays visible rather than silently disappearing." },
        ],
      },
      {
        id: 'contractor-payments',
        title: 'Track and pay contractors',
        summary: 'Two places to mark a contractor paid, and how due dates work.',
        blocks: [
          { type: 'p', text: 'The Overview section\'s "Contractors still to pay" panel lists every unpaid contractor assignment, most urgent first, each with a status — Upcoming, Due today, Overdue, or Payment date missing.' },
          { type: 'steps', items: [
            'Set a Due date on any row to start tracking it.',
            'Click "Mark paid" once you\'ve actually paid them, and fill in the amount, date, method, and an optional memo.',
          ] },
          { type: 'note', text: 'The same "Mark paid" action — labeled "Pay" there instead — is also available directly on an event\'s roster. Both write to the same underlying record, so marking a contractor paid from either screen shows up on the other.' },
          { type: 'note', text: "A contractor missing a saved rate shows up in an amber \"rates are missing\" callout instead of the payment list — add their rate on the event to bring them into the numbers." },
          { type: 'p', text: 'The "Who you owe" report, under Reports, shows this same information as a full sortable, exportable list.' },
        ],
      },
      {
        id: 'bookkeeper-export',
        title: 'Export for your bookkeeper',
        summary: 'One ZIP file with everything a bookkeeper or accountant needs.',
        blocks: [
          { type: 'p', text: 'Click "Export for bookkeeper," at the top of the Financials page, to build a ZIP package for a date range — and, on the Agency plan, for one managed group or the whole account.' },
          { type: 'list', items: [
            'A plain-language summary (README.txt) of the period.',
            'payment-history.csv — every recorded payment, one row each.',
            'items-to-review.csv — anything missing a receipt, a vendor/payee, or a linked record.',
            'Every receipt file you\'ve attached, organized in its own folder.',
          ] },
          { type: 'steps', items: [
            'Set the date range (This year, Last year, All time, or your own) and scope.',
            'Click "Review package" to see totals and what\'s missing before committing to anything.',
            'Click "Download ZIP package."',
          ] },
          { type: 'note', text: "Missing information never blocks the download — it's simply listed in items-to-review.csv so you know what to follow up on." },
          { type: 'tip', text: "This is an operational record export, not tax or accounting advice — it's built to make a bookkeeper's job easier, not to replace one." },
        ],
      },
    ],
  },
  {
    id: 'day-of',
    title: 'Running the Event',
    articles: [
      {
        id: 'event-roster',
        title: 'Build the day-of roster',
        summary: 'Getting the right people confirmed for a specific event.',
        blocks: [
          { type: 'p', text: "On an Event's Contractors tab: \"+ Add Contractor\" opens everyone not already on the roster (a tier-picker appears first if they have more than one pricing tier); \"+ Add Ensemble\" clones an entire saved group onto the roster in one click, skipping anyone already there." },
          { type: 'p', text: "From there, use the status tools and \"Send Email\" per row — see Track Who's Confirmed for the full breakdown of statuses, buckets, and what each control does." },
          { type: 'image', src: '/help/event-roster.png', alt: 'An event roster grouped by category, showing contractors with different confirm statuses and their rates' },
        ],
      },
      {
        id: 'email-templates',
        title: 'Email your roster',
        summary: 'Reusable email content with merge fields for real event details.',
        blocks: [
          { type: 'p', text: "Email Templates (its own page) is where you write the content you'll send to contractors — a template gets picked from a dropdown on a roster row, next to that row's \"Send Email\" button." },
          { type: 'p', text: 'Each template has a name, subject, a "Sends As" display name, and a body you can edit visually (rich text) or as raw HTML.' },
          { type: 'h', text: 'Merge fields' },
          { type: 'p', text: 'The left-hand "Insert Fields" panel lists tokens you can drop into the subject or body — things like {{ContractorFirstName}}, {{EventDate}}, {{VenueFullAddress}}, {{CrewList}} (a bulleted list of everyone on the same category), and {{AddToCalendar}} (a calendar link). Click one to copy it, then paste it where you want that detail to appear.' },
          { type: 'note', text: 'Sending is always manual right now — picking a template and clicking Send on a roster row. There\'s no automatic trigger tied to a status change yet.' },
          { type: 'image', src: '/help/email-templates.png', alt: 'The Email Templates page, showing an expanded template with Subject/Body fields on the right and a searchable Insert Fields panel of merge tokens on the left' },
        ],
      },
      {
        id: 'stage-plot',
        title: 'Stage Plot',
        summary: 'A drag-and-drop canvas for exactly where everything goes on stage.',
        blocks: [
          { type: 'p', text: "From an event, open Stage Plot to place icons on a to-scale canvas — mics, amps, drums, keys, strings, brass & woodwind, DJ & Electronic, lighting, staging, seating, a Utility category (power strips, stage boxes, cable ramp), and a dedicated PA & AV category (speakers, line arrays, a mixing board, amp racks, LED walls, projectors)." },
          { type: 'list', items: [
            'Drag an icon from the palette onto the canvas, or tap one then tap the canvas to place it (touch-friendly).',
            'Click an icon to select it, then use the toolbar to rotate, duplicate, align, or delete.',
            'Cable Ramp, Drape/Backdrop, and Truss can be stretched to real length using their side handles — they redraw cleanly at any length instead of distorting.',
            'Regular icons resize proportionally from their corner handles. Select one to enter an exact size and rotation, or resize several selected icons together.',
            'Undo/Redo, zoom controls, "Center All," and "Fit Stage" live in the toolbar.',
          ] },
          { type: 'h', text: 'Define the real stage' },
          { type: 'p', text: 'Open “Stage setup, dimensions and venue plan” to enter the stage width and depth, choose feet or meters, mark which edge faces the audience, and choose a rectangular, rounded, or thrust layout. You can show a measurement grid, center line, and editing-only print-safe guide.' },
          { type: 'p', text: 'Frequently used club, ballroom, festival, and theater sizes are available as starting presets. Named zones can identify areas such as monitor world, FOH, backstage, or restricted space, with exact positions and dimensions.' },
          { type: 'p', text: 'A PNG, JPG, or WebP venue plan can be added behind the stage and faded with the opacity control. GigWorks optimizes the image before saving it. Riser icons also accept exact real-world width and depth.' },
          { type: 'h', text: 'The Production List' },
          { type: 'p', text: "Select an icon and choose “Add Item for Selected Icon” when it should appear in the Production List below the canvas — who's playing, their instrument, whether they need 48V phantom power or AC power, and notes. The deliberate link keeps decorative or reference objects out of the input list. Click an icon to jump to its row, or the row's icon button to jump back to the canvas." },
          { type: 'p', text: 'There\'s also a Backline List for equipment the venue or band needs on hand (amps, risers, monitors) that isn\'t tied to a specific canvas icon.' },
          { type: 'image', src: '/help/stage-plot-production-list.png', alt: 'A stage plot canvas with several icons placed (line array, vocal mic, PA speaker, keyboard, drum kit, mixing board, cable ramp), and the Production List below with musician names and instruments filled in' },
          { type: 'tip', text: "Use the Email button to send the stage plot, Production List, and Backline List straight to your sound engineer or venue — check whichever sections you want included, and it also attaches a PDF. Selection outlines and editing handles are automatically removed from the sent images and PDF." },
          { type: 'h', text: 'Reusing a plot for a similar gig' },
          { type: 'p', text: 'Playing the same venue again, with the same lineup? Click "Save to Library" to save this event\'s canvas, Production List, and Backline List for reuse. You can also open Stage Plot Library from the main navigation and click "+ Add Stage Plot" to build a reusable template from scratch, with no event attached.' },
          { type: 'image', src: '/help/stage-plot-library.png', alt: 'The standalone Stage Plot Library listing reusable templates with page, channel, and backline counts', caption: 'The standalone Stage Plot Library — build templates here or save them from a gig.' },
          { type: 'p', text: 'On a gig, click "+ Add from Library," then choose "Add alongside current work" or "Replace selected sections." You can include any combination of Canvas pages, Production list, and Backline list. Replace permanently clears only the sections you checked; append keeps the current work and adds the selected template sections alongside it.' },
          { type: 'image', src: '/help/stage-plot-library-import.png', alt: 'Add from Stage Plot Library dialog with append or replace choices and checkboxes for Canvas pages, Production list, and Backline list', caption: 'Choose append or replace, then include only the sections this gig needs.' },
          { type: 'note', text: 'Adding a saved plot to an event creates an independent copy — editing it afterward never touches the saved original, and editing the saved original later never changes copies already added to an event.' },
          { type: 'note', text: 'Stage plots autosave. If the same page was changed somewhere else, "Updated elsewhere — reload" appears instead of silently overwriting the newer work.' },
        ],
      },
      {
        id: 'set-lists',
        title: 'Set Lists',
        summary: 'A saved library, pulled into any event in one click.',
        blocks: [
          { type: 'p', text: "Set List Library (its own page) is where you build and save reusable songs/sets. On any event's Set Lists tab, click \"+ Add from Library\" to copy a saved set list straight in. Review the copy and save the event; editing it afterward never touches the saved original." },
          { type: 'p', text: "From there you can reorder songs, and send the finished set list by email with a PDF and any downloadable sheet-music links attached." },
          { type: 'image', src: '/help/setlist-editor.png', alt: 'A set list editor showing a "Reception" set list with three songs added' },
        ],
      },
      {
        id: 'prep-sheets',
        title: 'Prep sheets & schedules',
        summary: 'The logistics doc that ties a schedule to who\'s covering what.',
        blocks: [
          { type: 'p', text: 'An event\'s prep/schedule tools let you lay out the day\'s timeline and group requests/notes by category (band, photo, video, etc.) — the same schedule you build here is what a proposal\'s optional Schedule section pulls from.' },
        ],
      },
    ],
  },
  {
    id: 'staying-on-top',
    title: 'Staying on Top of Things',
    articles: [
      {
        id: 'shared-inbox',
        title: 'Shared Inbox and email replies',
        summary: 'Receive business email, reply with attachments, and connect conversations to clients and bookings.',
        blocks: [
          { type: 'p', text: 'Inbox is shared by owners, admins, and team members with booking-management permission. It shows new messages sent to your verified receiving domain and replies to business emails sent by GigWorks. Event-specific contractor conversations remain in Contact History.' },
          { type: 'p', text: 'To receive new emails, open Settings → Email Domain → Use your own domain. Connect your domain, add the sending and Inbox receiving DNS records at your provider, then check status. If an existing custom domain has no receiving records, choose Set up Inbox receiving to generate them. Inbox displays an address you can share. Use a dedicated subdomain to preserve mail delivered to your existing Google or Microsoft inbox.' },
          { type: 'p', text: 'Select a conversation to read it, reply, download attachments, or link a client and booking. Known sender addresses are matched to a client when there is exactly one match; a booking is linked automatically only when that client has exactly one active booking. You can correct these links. Replies can include up to three files of 5 MB each.' },
          { type: 'p', text: 'Unread counts appear in the navigation and conversation list. Reading messages clears their notification. Archive removes a conversation from the main list; a new incoming reply brings it back. The account owner can receive email notifications, controlled by the checkbox at the top of Inbox.' },
          { type: 'p', text: 'Send a test from Email Domain settings, reply to it, then use Open test conversation to confirm delivery. If receiving is unavailable, the test reports that explicitly. This connects GigWorks email; it does not sync an existing Gmail or Outlook mailbox.' },
        ],
      },
      {
        id: 'reminders',
        title: 'Reminders',
        summary: 'Manual and recurring follow-ups, plus the conditions GigWorks watches automatically.',
        blocks: [
          { type: 'p', text: 'The Reminders page is a flat, filterable to-do list, each item optionally tied to a client, contractor, event, invoice, or booking. Click "+ Add Reminder" for a manual one, then search and pick the related record if you want one, a date and time (three "Quick set" buttons cover the common cases — Tomorrow, In 3 days, Next week), a note, and an optional "Email me when this reminder is due" checkbox.' },
          { type: 'h', text: 'Filtering the list' },
          { type: 'p', text: 'The status filter buttons — Open, Overdue, Completed — each show a live count. Open covers everything not yet completed, including anything overdue.' },
          { type: 'h', text: 'Recurring reminders' },
          { type: 'p', text: 'A manual reminder can repeat Daily, Weekly, or Monthly, with an optional end date. The next occurrence is created only when you mark the current one done. Delete the current open occurrence to stop the series.' },
          { type: 'image', src: '/help/reminder-create-recurring.png', alt: 'The Add Reminder form with related-record search, quick date buttons, timezone, repeat frequency, optional repeat end date, note, and email notification fields', caption: 'Create a standalone or related reminder, then optionally make it recurring.' },
          { type: 'h', text: "Things GigWorks flags on its own" },
          { type: 'list', items: [
            'Unconfirmed vendor — an event within a few days that still has at least one contractor who hasn\'t confirmed.',
            'Unsigned contract — an event within a few days whose contract still isn\'t fully signed.',
            'Deposit due — a booking\'s deposit due within a few days, or already overdue.',
            'Overdue invoice — a sent invoice a few days past its due date and still unpaid.',
            'Booking follow-up — a booking\'s own follow-up date has arrived.',
            'Event not marked complete — an event\'s date has passed and it\'s still not marked complete.',
            'Proposal awaiting response — a sent proposal that\'s gone several days without the client responding.',
          ] },
          { type: 'note', text: 'Each rule\'s exact threshold (how many days out or overdue it fires) is configurable under Settings → Reminder Rules, visible to owners/admins only. The list above uses each rule\'s default.' },
          { type: 'p', text: 'Auto-generated reminders go to the user who owns the reminder, falling back to the account owner when needed, and never duplicate no matter how often the check re-runs.' },
          { type: 'image', src: '/help/reminders-list.png', alt: 'The Reminders list, showing an open reminder tied to a client, with its date/time, note, and a Mark Done button' },
        ],
      },
      {
        id: 'dashboard',
        title: 'Your dashboard (Home)',
        summary: 'The at-a-glance view of where things stand.',
        blocks: [
          { type: 'p', text: 'Home leads with six stat tiles: Total Events, Upcoming Events, Upcoming Costs (total contractor cost across your upcoming events), Total Clients, Total Contractors, and how many gigs Needs Confirmation.' },
          { type: 'list', items: [
            'Overdue Invoices and At-Risk Events — two of the seven conditions Reminders watches for automatically, surfaced right on the dashboard too.',
            'Upcoming Events — your actual next gigs, with each contractor status shown inline.',
            'Top Contractors — who you book most, by number of bookings.',
            'Clients Needing Follow-up — anyone with an open reminder against them.',
          ] },
          { type: 'image', src: '/help/home-dashboard.png', alt: 'The Home dashboard, showing stat tiles, Overdue Invoices, At-Risk Events, Upcoming Events, Top Contractors, and Clients Needing Follow-up' },
        ],
      },
    ],
  },
];

// Flat list — used for the Help Center's search box (title/summary match)
// and for resolving a ?article= deep link without knowing its category.
export const HELP_ARTICLES_FLAT = HELP_CATEGORIES.flatMap((c) => c.articles.map((a) => ({ ...a, categoryId: c.id, categoryTitle: c.title })));
