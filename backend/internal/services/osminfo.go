package services

import (
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Minatr/travel-larper/backend/internal/external"
)

// cardPaymentTags are the OpenStreetMap tags saying a card is accepted: any card will do for a traveller.
var cardPaymentTags = []string{
	"payment:cards", "payment:credit_cards", "payment:debit_cards", "payment:visa", "payment:mastercard",
	"payment:maestro", "payment:american_express", "payment:cb", "payment:contactless",
}

// checkDateLayouts are the forms of a check_date: a day, or only its month.
var checkDateLayouts = []string{time.DateOnly, "2006-01"}

// OSMInfo is what OpenStreetMap tells of a place about to be added, offered in its form, never saved by itself.
type OSMInfo struct {
	Website string
	Phone   string
	// Free is true when the place is known to charge nothing (fee=no).
	Free bool
	// PaymentMethods lists the means of payment known to be accepted, card then cash.
	PaymentMethods []string
}

// readOSMInfo reads the practical details of an object, dropping a website or phone a place could not keep.
func readOSMInfo(object external.OSMObject, websiteMaxLength, phoneMaxLength int) OSMInfo {
	info := OSMInfo{Free: object.Tags["fee"] == "no", PaymentMethods: []string{}}
	if website := firstTag(object, "website", "contact:website"); validWebLink(website, websiteMaxLength) {
		info.Website = website
	}
	// Several numbers are separated by semicolons: the first is the main one.
	phone, _, _ := strings.Cut(firstTag(object, "phone", "contact:phone"), ";")
	phone = strings.TrimSpace(phone)
	if utf8.RuneCountInString(phone) <= phoneMaxLength && phonePattern.MatchString(phone) {
		info.Phone = phone
	}
	if slices.ContainsFunc(cardPaymentTags, func(tag string) bool { return object.Tags[tag] == "yes" }) {
		info.PaymentMethods = append(info.PaymentMethods, "card")
	}
	if object.Tags["payment:cash"] == "yes" || object.Tags["payment:coins"] == "yes" {
		info.PaymentMethods = append(info.PaymentMethods, "cash")
	}
	return info
}

// osmCheckedOn is the day a mapper last checked the object's hours, or else the object: nil when unknown or
// unreadable.
func osmCheckedOn(object external.OSMObject) *time.Time {
	text := firstTag(object, "check_date:opening_hours", "check_date")
	for _, layout := range checkDateLayouts {
		if day, err := time.Parse(layout, text); err == nil {
			return &day
		}
	}
	return nil
}

// firstTag is the value of the first of the tags the object has, empty when none.
func firstTag(object external.OSMObject, tags ...string) string {
	for _, tag := range tags {
		if value := object.Tags[tag]; value != "" {
			return value
		}
	}
	return ""
}
