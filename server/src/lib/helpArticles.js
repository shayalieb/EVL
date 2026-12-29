// ⚠️ SYNCED COPY — edit /src/lib/helpArticles.js (frontend), then copy it here.
// Railway builds this service from server/, so it cannot import from the top-level
// src/. server/test/helpArticles.test.js fails if the two copies differ.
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
    id: "getting-started",
    title: "Getting Started",
    articles: [
      {
        id: "welcome",
        title: "Welcome to GigWorks",
        summary: "The big picture: how Bookings, Events and the day-of tools fit together.",
        blocks: [
          { type: 'p', text: "A gig starts as a sales conversation and ends as a staffed, organized event. GigWorks keeps those as two records, a Booking and an Event, and hands one off to the other." },
          { type: 'h', text: "The path a gig takes" },
          { type: 'steps', items: [
            "Someone inquires, through your Booking Link or a link you send them.",
            "You review the inquiry and turn it into a Booking.",
            "You send a Proposal, then a Contract for e-signature.",
            "Once both sides have signed, the Booking becomes an Event.",
            "You build the roster, send invoices, prepare the stage plot, set list and run of show, then settle the gig afterward.",
          ] },
          { type: 'p', text: "You don't have to start every gig this way. \"+ Add Event\" on the Events page creates an Event directly, with no Booking behind it." },
          { type: 'p', text: "Stuck anywhere? The \"Help with this page\" button opens the article for the page you are on, beside your work. Home also has a \"Getting started\" checklist for your first gig." },
          { type: 'h', text: "Where things are in the menu" },
          { type: 'list', items: [
            "Overview: Home, Bookings, Events, Financials, Settlements, Inbox and Reminders.",
            "Resources: Clients, Venues, Contractors, Offerings, Set Lists, Stage Plot Library, Run of Show and Email Templates.",
            "Account: Import Data, Help and Settings.",
          ] },
          { type: 'note', text: "You only see the pages your permissions allow. Set Lists, Stage Plot Library and Run of Show are tools for bands and orchestras." },
          { type: 'tip', text: "New here? Read Bookings vs. Events next." },
        ],
      },
      {
        id: "setup",
        title: "Set up your business",
        summary: "What to fill in under Settings before you start booking gigs.",
        blocks: [
          { type: 'p', text: "Settings has a list of sections down the left side. On a phone, pick the section from the menu at the top." },
          { type: 'h', text: "My Profile" },
          { type: 'list', items: [
            "User Info: your own name, phone and password. It is separate for every person on the team.",
          ] },
          { type: 'h', text: "Business" },
          { type: 'list', items: [
            "Business Info: logo, business name and contact details, payment instructions, accent color, document layout and text size. These appear on proposals, contracts and invoices.",
            "Custom Fields: contractor categories, event types, event statuses and contractor inquiry statuses.",
            "Proposals & Contracts: saved wording to load into new documents.",
            "Booking Link: the inquiry link for your website.",
            "Email Domain: send from, and receive at, your own domain.",
            "Reminder Rules: when GigWorks reminds you automatically.",
          ] },
          { type: 'h', text: "Team, Money and Connections" },
          { type: 'list', items: [
            "Users: invite teammates and choose what each one can do.",
            "Client Payments: connect Stripe so clients can pay you online.",
            "Your Plan: what you pay GigWorks.",
            "Messaging: request a business number for texting contractors.",
            "Integrations: QuickBooks Online.",
          ] },
          { type: 'note', text: "Owners and admins see every section. Team members see User Info, Business Info, Custom Fields and Proposals & Contracts, and can only change the ones their permissions allow." },
          { type: 'image', src: '/help/settings-business.png', alt: "Settings, Business Info, showing the logo, business name, contact details and payment instructions fields" },
          { type: 'tip', text: "Before your first real booking, fill in Business Info including Payment Instructions, and set up your Booking Link." },
        ],
      },
      {
        id: "team-and-permissions",
        title: "Invite your team and set permissions",
        summary: "Choose what each person can see, change and do with money.",
        blocks: [
          { type: 'note', text: "Only owners and admins can open Settings → Users." },
          { type: 'steps', items: [
            "Open Settings → Users and click \"+ Invite Member.\"",
            "Enter their first name, last name and email, and choose how long the invitation stays valid.",
            "Pick a \"Role preset,\" or choose each permission yourself.",
            "Click \"Send Invitation.\"",
          ] },
          { type: 'h', text: "Role presets" },
          { type: 'list', items: [
            "View only: sees everything except money, changes nothing. New invitations start here.",
            "Booker: clients, venues and bookings.",
            "Coordinator: events, venues and contractors.",
            "Bookkeeper: money and settlements.",
          ] },
          { type: 'h', text: "Areas" },
          { type: 'p', text: "Clients, Venues, Contractors, Offerings, Bookings and Events are each set to None, View or Manage. Bookings includes proposals, contracts and invoices." },
          { type: 'h', text: "Money and setup" },
          { type: 'list', items: [
            "View financials.",
            "Record payments and expenses: needed to mark a contractor or an invoice paid.",
            "Export financial reports.",
            "Settlements and closing out gigs.",
            "Business info and custom fields.",
            "Email, proposal and contract templates.",
          ] },
          { type: 'p', text: "To change someone later, click \"Edit permissions\" on their row, then \"Save permissions.\"" },
          { type: 'image', src: '/help/settings-users.png', alt: "The Team Members list showing each person's role and a summary of their permissions" },
          { type: 'image', src: '/help/permissions-editor.png', alt: "The permissions window with a role preset, None, View and Manage choices for each area, and money and setup checkboxes" },
        ],
      },
      {
        id: "gigworks-assistant-training",
        title: "Use the Assistant and its lessons",
        summary: "Ask questions, request changes, and follow guided lessons that remember your progress.",
        blocks: [
          { type: 'p', text: "Click \"GigWorks Assistant\" at the top of any page." },
          { type: 'list', items: [
            "Chat: ask about your work, ask how to do something, or ask for a supported change. It asks you to confirm before changing records.",
            "Learn: short lessons with links to the right screens. You only see lessons your permissions allow.",
            "Activity: the confirmed changes the Assistant has made.",
          ] },
          { type: 'h', text: "Lessons" },
          { type: 'steps', items: [
            "Click \"Start lesson\" on the card near the top of the page, or open the Assistant and choose Learn.",
            "Open the current step to work in the real screen, or choose \"Ask Assistant\" for an explanation.",
            "Choose \"Mark complete & continue\" when you are done with the step.",
          ] },
          { type: 'tip', text: "Busy? Choose \"Remind me next week.\"" },
          { type: 'h', text: "Other AI helpers" },
          { type: 'list', items: [
            "\"Paste it here\" on a new booking: fill it in from an email or text your client sent.",
            "\"Draft with Assistant\" on a proposal.",
            "\"Build with AI\" on set lists and run of show.",
            "\"Check with AI\" on a settlement.",
            "\"What should I do first?\" on Home.",
          ] },
          { type: 'h', text: "What you will see in an answer" },
          { type: 'list', items: [
            "Answers appear as they are written, so you can start reading right away.",
            "A \"Checked\" line under an answer lists the records it looked at. Click one to open it and confirm the answer yourself.",
            "Suggested follow-up questions appear under the latest answer. Click one to ask it.",
            "On a phone, tap \"Dictate\" and speak your question. Your words land in the box for you to read; nothing is sent until you press Send.",
          ] },
          { type: 'image', src: '/help/assistant-answer.png', alt: "An Assistant answer with a Checked line naming what it looked at, two suggested follow-up questions, and a Dictate button beside Ask" },
          { type: 'tip', text: "Add GigWorks to your phone's home screen and press and hold its icon to find an Ask shortcut that opens the Assistant directly. See the article Use GigWorks on your phone." },
          { type: 'note', text: "Read anything the Assistant drafts before you save or send it." },
        ],
      },
      {
        id: "migration-center",
        title: "Migrate your data into GigWorks",
        summary: "Bring in clients and booking history, with a preview before anything is added.",
        blocks: [
          { type: 'p', text: "Open Import Data. Your source system is not changed. Keep your original export files until you have checked the result." },
          { type: 'steps', items: [
            "Choose your source: Google Calendar, PandaDoc, Client CSV, or Another system.",
            "Attach the export files, or connect Google Calendar with read-only access.",
            "Click \"Preview migration.\" Nothing is added during the preview.",
            "Read every warning. For each possible client match, choose the existing client, create a new one, or skip the row.",
            "Click \"Confirm and import,\" then \"Download migration report\" and keep it with your source files.",
          ] },
          { type: 'list', items: [
            "Clients are matched only by an exact email or phone number. A matching name is never enough.",
            "Every Google Calendar event becomes its own booking.",
            "Past events are imported into Completed Bookings.",
          ] },
          { type: 'note', text: "Recurring calendar rules, ZIP and PDF uploads, and one-click undo of an import are not supported." },
        ],
      },
      {
        id: "bookings-vs-events",
        title: "Bookings vs. Events, explained",
        summary: "The one distinction that makes the rest of the app make sense.",
        blocks: [
          { type: 'p', text: "A Booking is the sales stage: from first inquiry to signed contract and invoices. An Event is the running of the gig: staffing, stage plot, set list, run of show and costs." },
          { type: 'h', text: "How a Booking becomes an Event" },
          { type: 'list', items: [
            "As soon as both sides have signed the contract, GigWorks creates the Event automatically.",
            "Or click \"Confirm & make event →\" on the booking, or on its row in the Bookings list, at any time.",
          ] },
          { type: 'p', text: "A booking that has become an event shows a \"Converted to an event.\" banner with a \"View Event\" link." },
          { type: 'image', src: '/help/bookings-list-converted.png', alt: "The Bookings list, where a converted booking offers View Event instead of Confirm & make event" },
          { type: 'h', text: "Deleting and completing" },
          { type: 'p', text: "The Bookings and Events pages keep completed and deleted records on their own tabs. A deleted booking or event can be restored for 30 days, after which it is permanently erased." },
        ],
      },
    ],
  },
  {
    id: "roster",
    title: "Your Roster",
    articles: [
      {
        id: "add-contractor",
        title: "Add a contractor",
        summary: "Your roster of musicians, DJs and vendors, with their rates.",
        blocks: [
          { type: 'image', src: '/help/contractors-list.png', alt: "The Contractors list with name, email, phone, category, role, last contact and price" },
          { type: 'steps', items: [
            "Open Contractors and click \"+ Add Contractor.\"",
            "Enter their name and email, and a phone number if you have one.",
            "Choose a \"Category,\" and optionally a \"Role\" such as their instrument.",
            "Add one or more \"Pricing Tiers,\" each with a price and, if you like, overtime terms.",
            "Optionally set \"Payment preferences\" so the payment screen is filled in for you.",
          ] },
          { type: 'p', text: "A contractor with more than one pricing tier asks you which one to use when you add them to an event." },
          { type: 'image', src: '/help/contractor-modal.png', alt: "The Edit Contractor window with contact details, payment preferences, the gig calendar link and pricing tiers" },
          { type: 'note', text: "Deleting a contractor does not change past events, proposals or contracts." },
        ],
      },
      {
        id: "ensembles",
        title: "Group contractors into an Ensemble",
        summary: "Save a lineup once and reuse it.",
        blocks: [
          { type: 'steps', items: [
            "Open Offerings, go to the Ensembles section and click \"+ Add Ensemble.\"",
            "Name it and add its contractors.",
            "Optionally set a \"Package Price.\" Left blank, the price is the sum of the members' own rates.",
          ] },
          { type: 'image', src: '/help/ensemble-modal.png', alt: "The Add Ensemble window with a name, a contractor search and an optional package price" },
          { type: 'h', text: "Two ways to use it" },
          { type: 'list', items: [
            "On an event's Contractors tab, \"+ Add Ensemble\" adds every member as their own row.",
            "On a proposal or contract it is one priced line item. The client sees the instruments, never the musicians' names.",
          ] },
          { type: 'h', text: "Rates" },
          { type: 'p', text: "If your musicians have more than one rate level, choose each musician's level when you make the ensemble. That level is the starting rate on every proposal and roster that uses the ensemble, and the proposal line is priced from those rates. Members and their rates stay internal." },
        ],
      },
      {
        id: "roster-statuses",
        title: "Track who's confirmed",
        summary: "Statuses, the three groups, and what each row control does.",
        blocks: [
          { type: 'p', text: "Every contractor on an event has a status, such as Emailed or Confirmed. Each status belongs to one of three groups: Confirmed, Tentative or Not Avail. The event shows Confirmed once every contractor on it is in a Confirmed status." },
          { type: 'h', text: "On each contractor row" },
          { type: 'list', items: [
            "Buttons for email, text and WhatsApp.",
            "The current status, the price, and \"Pay.\"",
            "\"Edit\" opens the status list, lets you pick an email template and send it, and set start time, end time and overtime hours. It also shows the musician's rate, with the price of each rate level, and the extra pay overtime would add.",
            "\"Log msg\" records a text or WhatsApp you sent or received on your own phone with that contractor. See the article Text and WhatsApp from your own phone.",
            "A line underneath showing their schedule, rate, payment and any payment request.",
          ] },
          { type: 'p', text: "Above the rows, \"Bulk send\" emails one template to everyone on the selected category tab." },
          { type: 'image', src: '/help/event-roster.png', alt: "An event Contractors tab with category tabs, bulk send, and a confirmed contractor row with status, price and Pay" },
          { type: 'note', text: "Rename or add statuses under Settings → Custom Fields." },
        ],
      },
      {
        id: "gig-calendar-link",
        title: "The gig calendar link",
        summary: "A private page where a contractor sees their own gigs, with no login.",
        blocks: [
          { type: 'steps', items: [
            "Open the contractor from the Contractors page and find \"Gig calendar link.\"",
            "Click \"Copy Link,\" or \"Email Link\" if they have an email address.",
            "Use \"Confirmed gigs\" and \"Pending gigs\" to choose what appears.",
          ] },
          { type: 'h', text: "What the contractor can do" },
          { type: 'list', items: [
            "See each gig with its time and venue, and a calendar.",
            "Use \"Accept Gig\" or \"Decline\" on a gig that is still pending.",
            "Request payment for a gig. It is a request only; you review it under Financials → Payment requests.",
          ] },
          { type: 'p', text: "A contractor can also add their gigs to their own calendar. \"Connect Google Calendar\" on their page keeps a calendar of just their gigs up to date, with no pay information in it. Apple and Outlook users can subscribe to the same gigs. They can disconnect at any time." },
          { type: 'image', src: '/help/contractor-gig-page.png', alt: "A contractor's own gig page on a phone, listing confirmed gigs and a month calendar" },
          { type: 'note', text: "The regenerate button beside the link replaces it and turns off the old one." },
        ],
      },
    ],
  },
  {
    id: "pipeline",
    title: "Clients & the Booking Pipeline",
    articles: [
      {
        id: "clients-venues",
        title: "Clients and venues",
        summary: "Keep each client's history, and reuse venue details.",
        blocks: [
          { type: 'p', text: "Add them with \"+ Add Client\" or \"+ Add Venue,\" or let them be saved as you work: reviewing an inquiry creates a client when none matches, and a new venue typed on a booking or event is saved for reuse." },
          { type: 'image', src: '/help/clients-page.png', alt: "The Clients page with totals for repeat clients, booking value, days to pay and outstanding balance, above the client list" },
          { type: 'h', text: "The client page" },
          { type: 'p', text: "Click a client to see Overview, Timeline, Events & bookings, Money and Messages. From there you can set their stage, add tags, add other contacts, add follow-ups and notes, and start a new booking." },
          { type: 'image', src: '/help/client-record.png', alt: "A client page showing balance due, last contact, contacts, follow-ups and notes" },
          { type: 'h', text: "Venues" },
          { type: 'p', text: "A venue can hold its address, contact, event-day notes, load-in instructions and stage size. The stage size is used to start stage plots there." },
          { type: 'note', text: "Editing or deleting a saved venue does not change bookings or events already using a copy of it." },
        ],
      },
      {
        id: "inquiries",
        title: "Get inquiries flowing in",
        summary: "Two ways a prospective client can send you their details.",
        blocks: [
          { type: 'h', text: "Your Booking Link" },
          { type: 'p', text: "Under Settings → Booking Link. Put it on your website. It does not expire, and each submission is a new inquiry." },
          { type: 'h', text: "A link for one person" },
          { type: 'p', text: "Click \"+ Send Inquiry Link\" on the Bookings page, optionally enter their name and email, and click \"Generate Link.\" With an email it is sent for you. Either way you can copy it. It is valid for 30 days." },
          { type: 'image', src: '/help/send-inquiry-link-modal.png', alt: "The Send Inquiry Link window with a generated link, a Copy button and the links awaiting a response" },
          { type: 'note', text: "A link sent from inside an existing booking updates that booking instead of creating another." },
          { type: 'image', src: '/help/public-inquiry-form.png', alt: "The inquiry form a prospective client fills in, with their details, the event and the location" },
        ],
      },
      {
        id: "review-inquiry",
        title: "Turn an inquiry into a booking",
        summary: "Review what came in and apply it.",
        blocks: [
          { type: 'p', text: "New submissions are listed at the top of the Bookings page, each with a \"Review\" button." },
          { type: 'image', src: '/help/inquiry-banner.png', alt: "The Bookings page with a box listing a new inquiry response to review" },
          { type: 'steps', items: [
            "Click \"Review\" to read what they sent.",
            "If no client looks like them, a new one is created when you apply.",
            "If one might be the same person, compare and choose that client, or \"Create a new client.\"",
            "Click \"Apply — Create Booking,\" or \"Apply — Update Booking\" for a link sent from an existing booking. \"Dismiss\" discards it.",
          ] },
          { type: 'image', src: '/help/inquiry-client-new.png', alt: "An inquiry response saying no similar client was found, so a new one will be created", caption: "No similar client" },
          { type: 'image', src: '/help/inquiry-client-compare.png', alt: "An inquiry response showing a possible existing client with the same email", caption: "Possible match: you choose" },
          { type: 'note', text: "GigWorks never merges two client records for you." },
        ],
      },
      {
        id: "proposals",
        title: "Build and send a proposal",
        summary: "Turn a booking into a priced document the client can accept.",
        blocks: [
          { type: 'p', text: "Open a booking and go to its Proposal tab. If nothing is there yet, click \"Push to Proposal.\"" },
          { type: 'list', items: [
            "Your letterhead, the client and the event.",
            "Estimated hours and the schedule.",
            "Offerings and the deposit, as a fixed amount or a percentage.",
            "Additional Sections for riders, policies and other wording, with \"Save as Template.\"",
            "How long the client's link stays valid.",
          ] },
          { type: 'image', src: '/help/proposal-tab.png', alt: "A Proposal tab with the client, event, estimated hours, schedule and pricing" },
          { type: 'steps', items: [
            "Click \"Preview\" to see what the client will see.",
            "Click \"Send Proposal\" to email them a link.",
            "If you delivered it some other way, use \"Mark as Sent Manually\" in the \"⋯\" menu.",
          ] },
          { type: 'h', text: "What the client can do" },
          { type: 'p', text: "\"Accept Proposal\" or \"Request Revision.\" A revision needs a note explaining the change. Accepting is not the binding agreement; the contract is. Their response is final, so send a new proposal if something changes." },
        ],
      },
      {
        id: "contracts",
        title: "Contracts and e-signatures",
        summary: "Lock in the terms and get both signatures.",
        blocks: [
          { type: 'note', text: "The Contract tab needs a proposal with pricing first." },
          { type: 'steps', items: [
            "Under \"Move Proposal to Contract,\" check the title, recipient, pricing, sections and terms.",
            "Choose how long the signing link stays valid.",
            "Click \"Send Contract for Signature.\"",
          ] },
          { type: 'p', text: "You and the client can sign in either order. You can sign on the Contract tab under \"Your Signature,\" or from the link emailed to you." },
          { type: 'image', src: '/help/contract-tab-sent.png', alt: "The Contract tab after sending, listing the contract version and its awaiting signatures status" },
          { type: 'p', text: "The client confirms their email, reads the contract, types their full legal name, draws a signature, ticks the consent box and clicks \"Sign Contract.\"" },
          { type: 'image', src: '/help/contract-sign-client-view.png', alt: "The signing page as the client sees it, with pricing, terms and the signature box" },
          { type: 'h', text: "Changing a sent contract" },
          { type: 'p', text: "Every version stays on record. Before it is fully signed, \"Edit & Send Replacement\" sends a new version that replaces it. Once the client has signed, that version cannot be edited. After both have signed, use \"Create Addendum.\"" },
          { type: 'image', src: '/help/contract-fully-signed.png', alt: "A contract marked signed by both parties, with view and download buttons" },
        ],
      },
    ],
  },
  {
    id: "offerings",
    title: "Offerings & Pricing",
    articles: [
      {
        id: "offerings-basics",
        title: "Offerings: your price list",
        summary: "Reusable services and packages.",
        blocks: [
          { type: 'p', text: "Manage them on the Offerings page with \"+ Add Offering.\"" },
          { type: 'list', items: [
            "Flat Price: one amount.",
            "Per Unit: a number of units times a rate.",
            "Package: a price with a list of what is included, some of which can be optional.",
          ] },
          { type: 'image', src: '/help/offerings-page.png', alt: "The Services and Packages page listing offerings by type and value, with Ensembles below" },
          { type: 'note', text: "Changing a saved offering never changes copies already on a proposal, contract or invoice." },
        ],
      },
      {
        id: "adding-offerings",
        title: "Adding pricing to a document",
        summary: "The offering picker.",
        blocks: [
          { type: 'p', text: "\"+ Add Offering\" on a proposal, contract or invoice lets you:" },
          { type: 'list', items: [
            "Pick a saved offering.",
            "Add a one-time item with a name and amount, which is not saved to your list.",
            "Create a new offering, which is also saved for next time.",
            "Add an ensemble, on proposals and contracts.",
          ] },
        ],
      },
    ],
  },
  {
    id: "invoicing",
    title: "Invoicing & Getting Paid",
    articles: [
      {
        id: "connect-stripe",
        title: "Connect Stripe",
        summary: "So clients can pay invoices online.",
        blocks: [
          { type: 'p', text: "Payments go straight into your own bank account. GigWorks never holds the money." },
          { type: 'steps', items: [
            "Open Settings → Client Payments (owners and admins).",
            "Click \"Connect Stripe\" and complete Stripe's own sign-up.",
            "If Stripe still needs information, come back and finish onboarding.",
          ] },
          { type: 'image', src: '/help/settings-billing.png', alt: "Settings, Client Payments, showing the Stripe status and a Connect Stripe button" },
          { type: 'note', text: "Without Stripe you can still send invoices with \"Accept Payment\" turned off. Add Payment Instructions under Settings → Business Info so clients know how to pay you." },
        ],
      },
      {
        id: "create-invoice",
        title: "Create and send an invoice",
        summary: "From a signed contract to a sent invoice.",
        blocks: [
          { type: 'note', text: "Invoicing opens once the contract is signed by both sides." },
          { type: 'steps', items: [
            "Open the booking's Invoices tab. Set the deposit and its due date if you use one.",
            "Under \"Create Invoice,\" choose \"Deposit,\" \"Full contract,\" or, after something has been invoiced, \"Remaining balance.\"",
            "Check the recipient, due date, lines and memo.",
            "Leave \"Accept Payment\" on for online payment, or off to send it as a document only.",
            "Click \"Save Draft\" to keep working on it, or \"Send Invoice\" to email it.",
          ] },
          { type: 'p', text: "The screen shows the contract total, how much is already invoiced and what is left." },
          { type: 'image', src: '/help/invoice-composer.png', alt: "The Create Invoice form with Deposit and Full contract choices, recipient, due date and line items" },
          { type: 'p', text: "A client paying online uses the \"Pay\" button on their invoice page and is taken to Stripe. The invoice is marked paid when the payment succeeds." },
        ],
      },
      {
        id: "manual-payments",
        title: "Record a payment received outside GigWorks",
        summary: "Checks, cash, bank transfers and partial payments.",
        blocks: [
          { type: 'note', text: "You need the \"Record payments and expenses\" permission." },
          { type: 'steps', items: [
            "On the booking's Invoices tab, click \"Record Payment\" on the invoice.",
            "Enter the amount received this time, not the running total.",
            "Choose the date and method, add a memo, and click \"Record payment.\"",
          ] },
          { type: 'p', text: "Less than the balance leaves the invoice partly paid. You can also edit or send a draft, view or download the PDF, \"Void\" a sent invoice, and send a receipt once it is paid." },
          { type: 'image', src: '/help/invoice-history.png', alt: "The Invoice documents list with a draft invoice and its Edit, Send, View PDF, Download and Record Payment buttons" },
        ],
      },
    ],
  },
  {
    id: "financials",
    title: "Financials",
    articles: [
      {
        id: "financials-overview",
        title: "Understand your Financials page",
        summary: "Overview, Payment requests, Payments and Reports.",
        blocks: [
          { type: 'image', src: '/help/financials-overview.png', alt: "The Financials overview with money received, spent and the difference, and money expected in the next 30 days" },
          { type: 'h', text: "Overview" },
          { type: 'list', items: [
            "Money already received and spent, for the dates you choose.",
            "Money expected in the next 30 days. These are estimates.",
            "Still outstanding: what clients owe you and what you owe contractors, as of today.",
            "Contractors still to pay, and estimated profit by booking. Profit shows once the costs on a booking are complete.",
          ] },
          { type: 'h', text: "Payment requests" },
          { type: 'p', text: "Requests contractors send from their gig page. Review each one and approve it or return it for an update." },
          { type: 'h', text: "Payments" },
          { type: 'p', text: "Every recorded payment, newest first. Open one for its details." },
          { type: 'h', text: "Reports" },
          { type: 'p', text: "\"Who owes you\" and \"Who you owe,\" sortable, and exportable as CSV or PDF." },
          { type: 'note', text: "You need the \"View financials\" permission to open this page." },
        ],
      },
      {
        id: "record-expenses",
        title: "Record money paid out",
        summary: "Log an expense, or a payment to a contractor.",
        blocks: [
          { type: 'note', text: "Money from a client is recorded on the booking's invoice instead, so the balance stays right." },
          { type: 'steps', items: [
            "Open Financials → Payments and click \"+ Add money paid out.\"",
            "Say what it was for, how much and when.",
            "If it pays one of the listed unpaid gigs, choose it, so what you owe goes down.",
            "Optionally add details and a receipt, then click \"Add payment.\"",
          ] },
          { type: 'image', src: '/help/financials-add-payment.png', alt: "The Add money paid out form with what it was for, how much and when" },
          { type: 'note', text: "A recorded payment cannot be edited. Open it and undo it, then record it again. The original stays visible." },
        ],
      },
      {
        id: "contractor-payments",
        title: "Track and pay contractors",
        summary: "Where to mark a contractor paid.",
        blocks: [
          { type: 'p', text: "GigWorks records payments; you send the money yourself through your bank, Zelle, Venmo and so on." },
          { type: 'h', text: "From an event" },
          { type: 'steps', items: [
            "On the Contractors tab, click \"Pay\" on their row.",
            "Enter any overtime hours, the amount, date and method.",
            "Click \"Record payment\" to record it.",
          ] },
          { type: 'image', src: '/help/pay-contractor.png', alt: "The Pay window for a contractor with overtime hours, amount, date and payment method" },
          { type: 'h', text: "From Financials" },
          { type: 'p', text: "\"Contractors still to pay\" on the Overview lists unpaid gigs, most urgent first. Set a due date, which otherwise defaults to the event date, or click \"Mark paid.\" Both places update the same record." },
          { type: 'note', text: "You need the \"Record payments and expenses\" permission." },
        ],
      },
      {
        id: "settlements",
        title: "Settle and close out a gig",
        summary: "See what the gig made after commission, expenses and musicians, then lock the figures.",
        blocks: [
          { type: 'note', text: "You need the \"Settlements and closing out gigs\" permission." },
          { type: 'steps', items: [
            "Open Settlements and pick a gig, or click \"Settlement\" on an event.",
            "Check the band fee, what has been received, expenses and each musician's pay.",
            "Set the commission percentage and whether it is taken on the full total due or the client's band fee. Click \"Save.\"",
            "Fix anything listed in red, such as musicians who are still tentative.",
            "Click \"Close out gig.\"",
          ] },
          { type: 'p', text: "Closing locks the figures. If the event or its invoices change afterward you are told, and \"Reopen\" calculates them again. \"Download PDF\" saves the sheet." },
          { type: 'image', src: '/help/settlement.png', alt: "A settlement showing items to resolve, the band fee, amounts received, commission, expenses, musicians and what is left" },
          { type: 'tip', text: "Tick \"Use this commission for new settlements\" to make it your default." },
        ],
      },
      {
        id: "bookkeeper-export",
        title: "Export for your bookkeeper",
        summary: "One ZIP file with the records for a period.",
        blocks: [
          { type: 'steps', items: [
            "Click \"Export for bookkeeper\" at the top of Financials.",
            "Choose the dates.",
            "Click \"Review package\" to see totals and anything missing.",
            "Download the ZIP.",
          ] },
          { type: 'p', text: "It contains a plain-language summary, the payment history, a list of items to review, and the receipts you attached." },
          { type: 'note', text: "This is a record export, not tax or accounting advice." },
        ],
      },
    ],
  },
  {
    id: "day-of",
    title: "Running the Event",
    articles: [
      {
        id: "event-roster",
        title: "Build the event roster",
        summary: "Get the right people on a gig.",
        blocks: [
          { type: 'steps', items: [
            "Open the event's Contractors tab.",
            "Click \"+ Add Contractor,\" or \"+ Add Ensemble\" to add a saved lineup.",
            "Use \"Check availability\" under \"Who is free?\" to see who is already booked that day.",
          ] },
          { type: 'p', text: "Then send emails and track replies; see Track who's confirmed. If the gig needs nobody from outside, tick \"No outside staffing required.\"" },
          { type: 'image', src: '/help/event-roster.png', alt: "An event Contractors tab with the availability check, category tabs and contractor rows" },
        ],
      },
      {
        id: "email-templates",
        title: "Email your roster",
        summary: "Reusable emails with real event details filled in.",
        blocks: [
          { type: 'p', text: "Write templates on the Email Templates page. Click a field under \"Insert Fields\" to copy it, then paste it into the subject or body, for example {{ContractorFirstName}}, {{EventDate}} or {{VenueFullAddress}}. {{ContractorConfirmationButton}} adds a button to their gig page." },
          { type: 'image', src: '/help/email-templates.png', alt: "The Email Templates page with the Insert Fields list beside the saved templates" },
          { type: 'note', text: "Contractor emails are sent when you send them: from a contractor's row, or with \"Bulk send.\"" },
        ],
      },
      {
        id: "stage-plot",
        title: "Stage Plot",
        summary: "Lay out the stage, list the inputs, and send it to the venue or engineer.",
        blocks: [
          { type: 'p', text: "Open an event and click \"Stage Plot.\"" },
          { type: 'h', text: "1. Set up the stage" },
          { type: 'p', text: "Choose the shape, the audience side, a size or your own width and depth, and the stage height, then click \"Use this stage.\" Change it later with the \"Stage\" button." },
          { type: 'image', src: '/help/stage-plot-setup.png', alt: "The Set up this stage panel with shapes, audience side, preset sizes and dimensions" },
          { type: 'h', text: "2. Place your gear" },
          { type: 'list', items: [
            "\"Layouts\" drops in a typical arrangement, and can add the matching input list rows.",
            "Drag icons from the gear list, or tap one and then tap the stage.",
            "\"+ PA system,\" \"+ LED screen\" and \"+ Truss\" add larger rigs.",
            "Draw, Arrow, Add Note and Add Text mark up the plot. \"Set Scale\" calibrates the plot from two points a known distance apart.",
            "Rotate, duplicate, align or delete the selected icon. Use Undo, \"Fit Stage,\" \"Center All,\" snap and \"Tidy up\" to arrange.",
            "\"3D view\" shows the stage in three dimensions. \"+ Page\" adds another layout.",
          ] },
          { type: 'image', src: '/help/stage-plot-layouts.png', alt: "The Starter layouts window with rock band, duo, jazz trio, DJ booth and other arrangements" },
          { type: 'image', src: '/help/stage-plot-editor.png', alt: "A stage plot with drums, amps, vocal mics and monitors placed on a 40 by 24 foot stage" },
          { type: 'h', text: "3. Fill in the lists" },
          { type: 'p', text: "An icon goes on the Production List only when you add it: select it and click \"+ Add Item for Selected Icon,\" or add rows with \"+ Add Item\" or a layout. Record who plays, the instrument, 48V and power, and notes. The \"Technical details\" switch shows the fields an engineer needs." },
          { type: 'p', text: "Backline is for gear that must be there. \"Advancing & Notes\" tracks what the venue has confirmed, plus hospitality and rider notes. \"Review details\" lists anything worth fixing; it never stops you sending." },
          { type: 'image', src: '/help/stage-plot-production-list.png', alt: "The Production List tab with numbered inputs and a readiness summary" },
          { type: 'h', text: "4. Share it" },
          { type: 'list', items: [
            "\"Send Rider\" emails one package: contacts, schedule, plot, lists and monitor mixes, as one PDF or separate ones. Untick anything the recipient does not need.",
            "\"Share\" makes a read-only link. Later changes reach it only when you click \"Publish Update.\"",
            "\"Download\" saves a tech pack, the rider as PDF, or the page as an image.",
          ] },
          { type: 'image', src: '/help/stage-plot-send-rider.png', alt: "The Send Technical Package window with recipients, the sections to include and attachment choices" },
          { type: 'h', text: "Reuse it" },
          { type: 'p', text: "Under \"Library,\" choose \"Save to library.\" On another gig choose \"Add from library,\" then add alongside your current work or replace the sections you tick. You can also build templates on the Stage Plot Library page." },
          { type: 'image', src: '/help/stage-plot-library.png', alt: "The Stage Plot Library listing a saved setup with its page, channel and backline counts" },
          { type: 'image', src: '/help/stage-plot-library-import.png', alt: "The Add from Stage Plot Library window with add or replace choices and section checkboxes" },
          { type: 'note', text: "The plot saves as you work. If someone else saved the same page, you are told and can keep yours as a new page." },
        ],
      },
      {
        id: "set-lists",
        title: "Set Lists",
        summary: "Build sets once and copy them into any gig.",
        blocks: [
          { type: 'p', text: "Keep reusable sets on the Set Lists page. On an event, click \"Set Lists,\" then \"+ Add from Library,\" \"+ Add Set List,\" or \"Build with AI.\" The event gets its own copy." },
          { type: 'image', src: '/help/setlist-editor.png', alt: "An event set list with three songs, each with title, notes, link and sheet music fields" },
          { type: 'list', items: [
            "Give each song a title, notes, a link and sheet music, or attach a file.",
            "Drag or use the arrows to reorder.",
            "\"Save Changes,\" then \"Stage view\" for a large display, \"Download PDF,\" or \"Email Set List.\"",
          ] },
        ],
      },
      {
        id: "run-of-show",
        title: "Run of Show",
        summary: "A timed schedule for the day, shared with the venue and crew.",
        blocks: [
          { type: 'p', text: "Open an event and click \"Run of Show.\"" },
          { type: 'steps', items: [
            "Add lines with \"+ Add Line,\" choosing a type such as Load In, Soundcheck, Ceremony or Set, a time, a name and details.",
            "Or copy a saved one with \"+ Add from Library,\" or use \"Build with AI.\"",
            "Click \"Save Changes.\"",
            "Click \"Share\" for a read-only link. It always shows the current schedule.",
          ] },
          { type: 'image', src: '/help/run-of-show.png', alt: "A run of show with timed lines for load in, sound check, cocktail hour and first dance" },
          { type: 'tip', text: "\"Save to Library\" keeps it for the next similar gig." },
        ],
      },
      {
        id: "prep-sheets",
        title: "Prep sheets",
        summary: "One sheet with the event, schedule, crew, requests and documents.",
        blocks: [
          { type: 'p', text: "Open an event's Prep tab. It gathers the event details, location, schedule, crew with phone numbers and times, requests, notes and documents." },
          { type: 'list', items: [
            "\"Copy Client Form\" or \"Email Client Form\" asks the client for details.",
            "\"Download PDF\" or \"Email Prep Sheet\" sends it out.",
          ] },
        ],
      },
    ],
  },
  {
    id: "staying-on-top",
    title: "Staying on Top of Things",
    articles: [
      {
        id: "reminders",
        title: "Reminders",
        summary: "Your own follow-ups, plus the things GigWorks watches.",
        blocks: [
          { type: 'p', text: "Click \"+ Add Reminder,\" optionally link it to a client, contractor, event, invoice or booking, set the date and time, write the note, and tick \"Email me when this reminder is due\" if you want an email." },
          { type: 'image', src: '/help/reminder-create-recurring.png', alt: "The Add Reminder window with related record, date, time, quick set buttons, repeat and note" },
          { type: 'p', text: "A reminder can repeat daily, weekly or monthly. The next one is created when you mark the current one done. The Open, Overdue and Completed buttons filter the list, and \"Snooze\" moves one later." },
          { type: 'image', src: '/help/reminders-list.png', alt: "The Reminders list with Open, Overdue and Completed filters and a reminder with Snooze and Mark Done" },
          { type: 'h', text: "Automatic reminders" },
          { type: 'list', items: [
            "Unconfirmed vendor or unsigned contract as an event approaches.",
            "Deposit due, and invoice reminders, which can also go to the client.",
            "Booking follow-up date reached, or a proposal with no response.",
            "Event date passed but not marked complete.",
            "A past client to rebook, or an event anniversary.",
            "New inquiry emails.",
          ] },
          { type: 'note', text: "Turn these on or off and set the timing under Settings → Reminder Rules (owners and admins)." },
        ],
      },
      {
        id: "shared-inbox",
        title: "Inbox and email replies",
        summary: "Read and answer client messages in one place.",
        blocks: [
          { type: 'p', text: "Inbox is shared by everyone with permission to manage bookings. Replies to emails GigWorks sends for you arrive here. To receive new email sent to your own address, set up Email Domain first." },
          { type: 'list', items: [
            "Filter by All, Unread or Archived.",
            "Open a conversation to reply, download attachments, or link it to a client and booking.",
            "Tick the box at the top to email the account owner about new messages.",
          ] },
          { type: 'image', src: '/help/inbox.png', alt: "The Inbox with a conversation list and filters for All, Unread and Archived" },
          { type: 'note', text: "Contractor conversations about a gig stay with that event. This does not copy an existing Gmail or Outlook mailbox." },
        ],
      },
      {
        id: "email-domain",
        title: "Use your own email domain",
        summary: "Send from your own address and receive replies in Inbox.",
        blocks: [
          { type: 'note', text: "Owners and admins only. You need a domain you control." },
          { type: 'steps', items: [
            "Open Settings → Email Domain and choose \"Use your own domain.\"",
            "Enter a subdomain such as mail.yourcompany.com and click \"Connect my domain.\"",
            "Add the DNS records shown to you at your domain provider. Add them; do not replace your existing records.",
            "Click \"Check Status.\" \"Check my DNS\" shows which records are still missing or wrong.",
            "Choose your sender address and click \"Send test email.\" Reply to it to confirm Inbox receives.",
          ] },
          { type: 'image', src: '/help/email-domain.png', alt: "Settings, Email Domain, with the choice to use your own domain and the field to enter it" },
          { type: 'tip', text: "A subdomain keeps GigWorks email separate from your website and your current inbox. DNS changes can take a few hours." },
        ],
      },
      {
        id: "phone-messages",
        title: "Text and WhatsApp from your own phone",
        summary: "Message with your own number, then keep the conversation with the client or contractor.",
        blocks: [
          { type: 'p', text: "You do not need a business texting number. GigWorks opens your own Messages or WhatsApp with your text ready. You press Send there, and GigWorks keeps a record next to the person's emails." },
          { type: 'h', text: "Send a message" },
          { type: 'steps', items: [
            "Open a client and go to the Messages tab. Choose Text or WhatsApp, and type your message.",
            "Under \"Or send from your own phone,\" open WhatsApp or Messages. Press Send there.",
            "Come back to GigWorks. When it asks \"Did you send it?\", click \"Yes, log it.\" Click \"Not yet\" if you changed your mind.",
          ] },
          { type: 'image', src: '/help/phone-messages.png', alt: "A client's Messages tab with logged WhatsApp messages marked from your phone, Open chat and Copy message links, and the Did you send it question under the message box" },
          { type: 'h', text: "Keep their reply" },
          { type: 'p', text: "GigWorks cannot see your phone, so replies are added by you. Click \"Log a reply they sent,\" paste what they wrote and click \"Save reply.\" For a contractor, click \"Log msg\" on their row in the event roster." },
          { type: 'h', text: "Find the chat again" },
          { type: 'list', items: [
            "\"Open chat\" under a message opens that person's chat in WhatsApp or Messages. WhatsApp cannot jump to a single message, so it opens the chat.",
            "\"Copy message\" copies the text, so you can find or reuse it.",
          ] },
          { type: 'note', text: "Messages you logged are marked \"from your phone.\" GigWorks only stores what you enter. It does not read your phone, and nothing is sent by GigWorks. The person needs a phone number saved on their record." },
        ],
      },
      {
        id: "phone-app",
        title: "Use GigWorks on your phone",
        summary: "Add it to your home screen and talk to the Assistant while you are on the move.",
        blocks: [
          { type: 'steps', items: [
            "Open GigWorks in your phone's browser and sign in.",
            "On iPhone, tap Share, then Add to Home Screen. On Android, open the browser menu and choose Install app or Add to Home screen.",
            "Open GigWorks from the new icon. It opens like an app, without the browser bars.",
          ] },
          { type: 'list', items: [
            "Press and hold the icon to find the Ask shortcut, which opens the Assistant straight away.",
            "In the Assistant, tap \"Dictate\" to speak your question instead of typing it.",
            "Use an AI app you already have, such as Claude or ChatGPT, to work with GigWorks by chat. See the article Use GigWorks from Claude, ChatGPT and other AI apps.",
          ] },
          { type: 'tip', text: "Gig day: ask what is on your schedule today, and tap a result to open the event." },
        ],
      },
      {
        id: "connect-gmail",
        title: "Sign in with Google and send from your Gmail",
        summary: "Use your Google account to sign in, and send GigWorks email from your own Gmail address.",
        blocks: [
          { type: 'list', items: [
            "Sign in: on the sign-in page, use the Google button. If your Google email matches an existing login, GigWorks links them. Otherwise it creates your account on the plan you chose.",
            "Send from your Gmail: open Settings → Email Domain and click \"Connect Gmail.\" Email GigWorks sends for you then comes from that address, with no domain setup.",
          ] },
          { type: 'note', text: "GigWorks asks Google only for permission to send. Replies still arrive in Inbox through your GigWorks reply address. Click \"Disconnect\" in the same card to stop using Gmail." },
        ],
      },
      {
        id: "connect-ai-app",
        title: "Use GigWorks from Claude, ChatGPT and other AI apps",
        summary: "Connect an AI app once, then check your schedule, add a client or send a document from your phone.",
        blocks: [
          { type: 'p', text: "If you already use an AI app such as Claude or ChatGPT, you can add GigWorks to it as a connector. Then you can ask it things like \"What is on my schedule this week?\" or to add a new client by name, without opening GigWorks." },
          { type: 'steps', items: [
            "Open Settings → User Info and find \"Use GigWorks from your AI app.\" Click \"Copy address.\"",
            "In your AI app, open its connector settings and choose to add a custom connector. Paste the address.",
            "Your AI app sends you to GigWorks. Sign in if asked, check the app name, and click \"Allow.\"",
            "Ask your AI app a question about your gigs.",
          ] },
          { type: 'image', src: '/help/connect-ai-app.png', alt: "Settings, User Info, the card with the address to copy and the three steps for adding GigWorks to an AI app" },
          { type: 'h', text: "What it can and cannot do" },
          { type: 'list', items: [
            "It can look up your schedule, bookings, clients, invoices and more, using only what you are allowed to see in GigWorks.",
            "It can prepare changes such as a new client, a reminder, a booking or a document to send. Nothing changes until you tell the AI app to go ahead.",
            "Contracts are legal documents. Before one is sent you are asked to review it and confirm you did.",
          ] },
          { type: 'tip', text: "Add the AI app to your phone too, then you can use it while you are traveling to a gig. The in-app Assistant works the same way: it asks you before it changes anything, and your permissions apply to both." },
          { type: 'note', text: "Your AI app may need a paid plan to add custom connectors. To stop an app from using GigWorks, click \"Disconnect\" next to it in Settings → User Info." },
        ],
      },
      {
        id: "dashboard",
        title: "Your dashboard (Home)",
        summary: "What needs attention and what is coming up.",
        blocks: [
          { type: 'image', src: '/help/home-dashboard.png', alt: "Home with a Needs your attention list above the totals, overdue invoices and at-risk events" },
          { type: 'list', items: [
            "Needs your attention: unread messages, unconfirmed gigs, gigs not closed out and more. Click one to open it.",
            "Totals for events, upcoming events and costs, clients, contractors and gigs needing confirmation.",
            "Overdue Invoices and At-Risk Events.",
            "Upcoming Events, Top Contractors and Clients Needing Follow-up.",
          ] },
          { type: 'note', text: "You only see figures your permissions allow." },
        ],
      },
    ],
  },
];

// Flat list — used for the Help Center's search box (title/summary match)
// and for resolving a ?article= deep link without knowing its category.
export const HELP_ARTICLES_FLAT = HELP_CATEGORIES.flatMap((c) => c.articles.map((a) => ({ ...a, categoryId: c.id, categoryTitle: c.title })));
