# Data protection (PR-17)

The system processes personal data of people at Randicor Epic and at its suppliers, so the Personal Data Protection
Act 2010 (PDPA) applies, as amended by the Personal Data Protection (Amendment) Act 2024. The amendments came into
force in stages during 2025; the last stage (1 June 2025) added the duty to appoint a data protection officer, mandatory
data breach notification and the right to data portability. This page is a technical note, not legal advice: the
company's data protection officer should confirm it.

## What personal data the system holds, and why

| Data | Whose | Why it is needed | Where |
| --- | --- | --- | --- |
| Name, work email | Every account (suppliers' staff, item managers, procurement, administrators) | Sign-in, and to show who submitted or approved a price | `users` table |
| Password | Every account | Sign-in. Stored only as a bcrypt hash (cost 12); the password itself is never stored or logged | `users.password_hash` |
| Who did what, when | Every account | Audit trail required for price changes (PR-4) | `audit_log` (user id and email) |
| Supplier company name, country, currency | Supplier companies (not people) | Comes from SAP (LFA1) | `vendors` |

**Kept to what is needed:** no phone numbers, addresses, ID numbers or personal contact details are collected. Supplier
accounts use a work email. Reasons for price changes are business text; suppliers are told not to put personal data in them
(the form says what a reason should contain).

**Not stored or sent:** the AI service receives only item numbers and names, supplier company names, dates, price
directions and the reason text, never account names or emails. Logs never contain passwords, keys, cookies or emails
(request logs carry only the user id). The browser never receives the AI key.

## How long it is kept

| Data | Kept for | Then |
| --- | --- | --- |
| Accounts | While the person works with Randicor Epic | The administrator **disables** the account when the person leaves (sign-in stops at once) |
| Submissions and audit trail | 7 years (business and tax records) | Removed with a database clean-up by the administrator after 7 years; the audit trail cannot be edited by the application |
| Backups | 30 days of daily backups (see the runbook) | Older backup files are deleted |
| Application logs | 30 days (console / Docker log rotation) | Rotated away |

## The PDPA principles, and how the system supports them

| Principle | In the system |
| --- | --- |
| General, notice and choice | The company tells suppliers (in the supplier agreement or the account email) what is collected and why, as above |
| Disclosure | Data stays in the company's own database; only the AI fields listed above go to the AI service (OpenAI), as a processor |
| Security | Hashed passwords, account lockout, role checks on every server route, httpOnly sameSite cookies (secure over HTTPS), security headers, rate limits, encrypted transport when deployed behind HTTPS; database file in the user's or server's protected data folder |
| Retention | As in the table above |
| Data integrity | Suppliers see and correct their own submissions by submitting a new price; nothing is overwritten |
| Access | A person can ask the administrator for a copy of their account data and their audit entries (database query in the runbook); this also serves the new right to data portability |

## Responsibilities under the 2024 amendments

- **Data protection officer:** Randicor Epic appoints one and registers the appointment; the runbook names who operates the system.
- **Data breach:** if the database, a backup or the AI key is exposed, follow "Security incident" in `docs/runbook.md`: rotate
  secrets, disable affected accounts, and inform the data protection officer at once, so the Commissioner and affected people
  can be notified as the amended Act requires.
- **Cross-border transfer:** the AI service is outside Malaysia. Only the business fields listed above are sent, no personal data.
