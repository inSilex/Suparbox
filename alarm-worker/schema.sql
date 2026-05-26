CREATE TABLE pending_alarms (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	alarm_time DATETIME NOT NULL,
	subscription_json TEXT NOT NULL,
	booking_json TEXT NOT NULL
);

CREATE INDEX idx_alarm_time ON pending_alarms(alarm_time);
