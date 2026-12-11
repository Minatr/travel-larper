package services

// categoriesByTag guess a place's category from its main OpenStreetMap tag ("amenity=restaurant"): an explicit list,
// so that a guess is always one we chose. A tag missing here guesses nothing; the user picks.
var categoriesByTag = map[string]string{
	"amenity=restaurant":       "food",
	"amenity=cafe":             "food",
	"amenity=fast_food":        "food",
	"amenity=food_court":       "food",
	"amenity=ice_cream":        "food",
	"amenity=biergarten":       "food",
	"amenity=bar":              "nightlife",
	"amenity=pub":              "nightlife",
	"amenity=nightclub":        "nightlife",
	"amenity=theatre":          "nightlife",
	"amenity=cinema":           "nightlife",
	"amenity=arts_centre":      "visit",
	"amenity=place_of_worship": "visit",
	"amenity=marketplace":      "shopping",
	"tourism=museum":           "visit",
	"tourism=attraction":       "visit",
	"tourism=gallery":          "visit",
	"tourism=artwork":          "visit",
	"tourism=theme_park":       "visit",
	"tourism=zoo":              "visit",
	"tourism=aquarium":         "visit",
	"tourism=viewpoint":        "nature",
	"tourism=hotel":            "lodging",
	"tourism=hostel":           "lodging",
	"tourism=guest_house":      "lodging",
	"tourism=motel":            "lodging",
	"tourism=apartment":        "lodging",
	"tourism=chalet":           "lodging",
	"tourism=camp_site":        "lodging",
	"tourism=alpine_hut":       "lodging",
	"leisure=park":             "nature",
	"leisure=garden":           "nature",
	"leisure=nature_reserve":   "nature",
	"leisure=beach_resort":     "nature",
	"boundary=national_park":   "nature",
}

// categoriesByKey guess the category of every value of an OpenStreetMap key: any shop is shopping, any historic
// monument a visit, any natural feature (peak, beach, wood) nature.
var categoriesByKey = map[string]string{
	"shop":     "shopping",
	"historic": "visit",
	"natural":  "nature",
}

// guessCategory returns the category of a place of OpenStreetMap tagged key=value, or "" when none fits.
func guessCategory(key, value string) string {
	if category, found := categoriesByTag[key+"="+value]; found {
		return category
	}
	return categoriesByKey[key]
}
