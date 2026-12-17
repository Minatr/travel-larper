package config

// Bounds of a place's text fields, in characters.
const (
	// PlaceNameMaxLength caps a place's name: room for the longest real names, too short for a text pasted by mistake.
	PlaceNameMaxLength = 200
	// PlaceAddressMaxLength caps its address: Photon's labels are a street and a town, far shorter.
	PlaceAddressMaxLength = 300
	// PlaceCityMaxLength caps the town of its address.
	PlaceCityMaxLength = 100
	// PlaceWebsiteMaxLength caps its website: booking links carry long parameters, 2000 is what browsers keep safely.
	PlaceWebsiteMaxLength = 2000
	// PlaceNotesMaxLength caps its notes: a few paragraphs, as the country notes allow.
	PlaceNotesMaxLength = 5000
)

// PlacePriceMaxCents caps the estimated price of a place, in cents: a million in any currency, far above a ticket or a
// night, and safe from overflow when prices add up.
const PlacePriceMaxCents = 100_000_000

// PlaceHoursMaxRanges caps the opening ranges of a day: two cover a lunch break, and keep the form short on a phone.
// OpenStreetMap hours with more are shown as unreadable.
const PlaceHoursMaxRanges = 2
