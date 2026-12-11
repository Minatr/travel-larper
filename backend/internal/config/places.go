package config

// Bounds of a place's text fields, in characters.
const (
	// PlaceNameMaxLength caps a place's name: room for the longest real names, too short for a text pasted by mistake.
	PlaceNameMaxLength = 200
	// PlaceAddressMaxLength caps its address: Photon's labels are a street and a town, far shorter.
	PlaceAddressMaxLength = 300
	// PlaceCityMaxLength caps the town of its address.
	PlaceCityMaxLength = 100
)
