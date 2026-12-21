// The written parts of a rider, in the order a venue reads them. One list drives the editor, the PDF cover, the email
// and the share page, so a field added here shows up everywhere. The server keeps the same keys (RIDER_NOTE_KEYS).
export const RIDER_FIELDS = [
  { key: 'power', label: 'Power', placeholder: 'What we need at each position: outlets, amps, voltage, clean power for FOH…' },
  { key: 'stage', label: 'Stage requirements', placeholder: 'Minimum stage size and height, surface, cover or weather protection, riser needs…' },
  { key: 'sound', label: 'Sound & monitors', placeholder: 'Console and channel count, wedges or in-ears, whether we bring our own FOH engineer…' },
  { key: 'crew', label: 'Crew & stage hands', placeholder: 'Who we bring, and how many local stage hands we need and when…' },
  { key: 'logistics', label: 'Parking, loading & green room', placeholder: 'Truck and van parking, loading dock, load-in route, green room, WiFi…' },
  { key: 'hospitality', label: 'Hospitality', placeholder: 'Meals, drinks and water, towels, guest list…' },
  { key: 'dietary', label: 'Dietary needs', placeholder: 'Allergies, vegetarian or vegan, anything the caterer must know…' },
  { key: 'emergency', label: 'Emergency & day-of contacts', placeholder: 'Tour manager plus a second person, with phone numbers…' },
  { key: 'general', label: 'Rider notes', placeholder: 'Anything else the venue should know: curfew, special requests…' },
];
export const RIDER_NOTE_KEYS = RIDER_FIELDS.map((field) => field.key);

// [label, text] rows for the fields that have text, ready for a table.
export const riderNoteRows = (notes = {}) => RIDER_FIELDS.filter((field) => notes?.[field.key]).map((field) => [field.label, notes[field.key]]);
