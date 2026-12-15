package config

// Settings of the admin panel.
const (
	// APIUsageDaySlices cuts the last 24 hours of the API usage into slices of an hour.
	APIUsageDaySlices = 24
	// APIUsageMonthSlices cuts the last 30 days of the API usage into slices of 24 hours.
	APIUsageMonthSlices = 30
	// AdminFailingServiceFailures is how many failures in 24 hours put a service on the admin's to-do list: a few
	// timeouts happen, ten say something is wrong.
	AdminFailingServiceFailures = 10
	// AdminAccountsPageSize is how many accounts a page of the admin panel lists.
	AdminAccountsPageSize = 50
	// AdminAccountSearchMaxLength caps the account search, in characters: past a full email, it finds nothing more.
	AdminAccountSearchMaxLength = 100
)
