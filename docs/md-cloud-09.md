# Daily repository monitor

At 00:10 Tehran the database requests public metadata for one fixed GitHub repository without credentials, then overwrites a single private status row. The API receives no clinic records. Last push is a proxy for maintenance activity. It cannot establish Actions enablement. A failed check preserves the previous push timestamp but returns unavailable. Monitor via the admin backup card or the daily report. A paused database cannot run cron.

## Release review required

Hosted Supabase placed http 1.6 in extensions under supabase_admin despite the requested private schema. The attempted revoke did not remove inherited PUBLIC execution of generic HTTP routines. Do not expose extensions or md_daily in Data API schemas or grant general SQL access to clients. Review effective grants and API exposure before patient use. The dedicated monitor routines and table deny anon, authenticated and service_role access. Do not add credentials or a user-controlled destination to this monitor.
