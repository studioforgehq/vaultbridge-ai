export interface SampleDoc {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  text: string;
}
export const sampleDocs: SampleDoc[] = [
  {
    id: 'dpa',
    title: 'Cross-Border SaaS DPA',
    subtitle: 'Data processing · 8 clauses',
    category: 'DATA PROCESSING',
    text: `CROSS-BORDER SAAS DATA PROCESSING AGREEMENT
Confidential — illustrative sample, all identities are fictional.

Controller: Alpine Meridian AG
Company: Harborlight Systems Ltd
Contact: Elena Hartmann
Email: elena.hartmann@example.test
Phone: +41 44 555 01 82
Tax ID: CHE-123.456.789
IBAN: CH93 0076 2011 6238 5295 7
Annual subscription: CHF 48,000

1. PURPOSE AND SCOPE
Harborlight Systems Ltd shall process customer support tickets, account records, employee contact details, and usage analytics on behalf of Alpine Meridian AG. The parties intend that processing remain limited to the documented purposes of this agreement. Service access is limited to authorized personnel with confidentiality commitments.

2. INTERNATIONAL TRANSFERS
The Processor may transfer personal data to any country without prior written consent or an approved transfer safeguard. The Controller is responsible for assessing all onward transfers, including those by subprocessors. Hosting regions may be changed at the Processor's sole discretion with no advance notice.

3. SUBPROCESSORS
The Processor may appoint or replace any subprocessor without notifying the Controller. The Controller shall have no right to object to a subprocessor or terminate the affected service. The Processor disclaims responsibility for subcontractor acts and omissions.

4. SECURITY AND INCIDENTS
The Processor will maintain commercially reasonable security measures. The Processor shall notify the Controller of a data breach within 30 days of discovery. No obligation to preserve evidence, support regulator inquiries, or reimburse incident response costs is included.

5. AUTOMATIC RENEWAL AND PRICING
The subscription will automatically renew for successive 24-month periods unless canceled at least 120 days before expiry. Renewal charges may increase by up to 35% without additional approval. Early termination requires payment of all remaining subscription fees.

6. LIABILITY AND INDEMNITY
The Controller accepts unlimited liability for all claims related to use of the service, including claims caused by the Processor. The Processor's aggregate liability is limited to one month of fees. Neither data protection failures nor confidentiality breaches are excluded from this cap.

7. RETENTION AND EXIT
Upon termination, the Processor may retain all customer data indefinitely for product improvement. Export assistance is optional and may be charged separately. There is no deadline for deleting backups or certifying deletion.

8. ORDER OF PRECEDENCE
Any online policy published by the Processor takes precedence over this signed agreement. The Processor may amend terms unilaterally by posting an update. Continued use constitutes acceptance.

Signed by: Elena Hartmann
Billing contact: elena.hartmann@example.test`,
  },
  {
    id: 'sow',
    title: 'Freelance Software SOW',
    subtitle: 'Services agreement · 6 clauses',
    category: 'SOFTWARE SERVICES',
    text: `FREELANCE SOFTWARE STATEMENT OF WORK
Confidential — fictional sample for evaluation.

Client: Northstar Commerce LLC
Consultant: Jordan Ellis
Email: jordan.ellis@example.test
Phone: +1 (415) 555-0184
EIN: 12-3456789
Project fee: USD 36,000
API key: sk-proj-demoSecretNotReal_123456789

1. DELIVERABLES
Jordan Ellis will build a reporting dashboard with authentication, a transaction import workflow, and operational documentation. The Client will provide timely access to test systems and appoint a decision maker. Milestones are discovery, prototype, implementation, and handover over a twelve-week period.

2. ACCEPTANCE
The Client may reject deliverables at its sole discretion without written reasons or a deadline. There is no deemed acceptance and the Consultant must continue revising the work at no additional charge. Changes in scope do not extend milestone dates.

3. INTELLECTUAL PROPERTY
All intellectual property, including pre-existing tools, libraries, templates, and unrelated future inventions, is assigned to the Client upon creation, even before payment. The Consultant may not reuse general methods or know-how developed during the engagement.

4. LIABILITY
The Consultant accepts unlimited liability for all losses, including indirect losses, lost profits, and consequential damages. This obligation includes acts of the Client and third-party service providers. The indemnity survives indefinitely with no right to control the defense.

5. PAYMENT AND TERMINATION
Invoices are payable within 90 days of acceptance. The Client may terminate for convenience with immediate effect and shall owe no payment for completed work or committed costs. The Consultant must transfer all working files before receiving final payment.

6. CONFIDENTIALITY
Confidential information excludes information already public or independently developed. Each party shall protect confidential information with reasonable care for three years. Disclosures required by law are permitted with advance notice where lawful.

Signed by: Jordan Ellis`,
  },
  {
    id: 'nda',
    title: 'Executive Offer & Mutual NDA',
    subtitle: 'Employment & NDA · 6 clauses',
    category: 'PEOPLE & CONFIDENTIALITY',
    text: `EXECUTIVE CONSULTING OFFER AND MUTUAL NDA
Confidential — all personal details are fictional.

Employer: Redwood Strategy GmbH
Employee: Morgan Vale
Email: morgan.vale@example.test
Phone: +44 20 7946 0192
SSN: 123-45-6789
Annual salary: EUR 185,000
Signing bonus: EUR 25,000
IBAN: DE89 3704 0044 0532 0130 00

1. ENGAGEMENT
Morgan Vale will advise the board on market expansion and oversee commercial partnerships. The role is initially remote with reasonable business travel. Reporting is to the managing director with a quarterly performance review.

2. RESTRICTIVE COVENANTS
The Employee may not work for any competitor worldwide for 36 months after termination, regardless of role, reason for termination, or compensation. This non-compete also prohibits passive investment in any company in the industry. No geographic or product-market limits apply.

3. COMPENSATION AND CLAWBACK
Salary is paid monthly. The signing bonus must be repaid in full upon termination for any reason within three years, including redundancy. The Employer may deduct any disputed amount from salary without consent.

4. CONFIDENTIALITY
Both parties shall protect non-public business information. Confidential information includes material already in the public domain and information independently developed without access to the disclosing party. Confidentiality continues forever, with no disclosure exception for legal advice or protected whistleblowing.

5. INTELLECTUAL PROPERTY
The Employee assigns all pre-existing intellectual property and all future inventions, including work created outside business hours unrelated to the Employer's business. No schedule of excluded inventions is permitted.

6. DISPUTES AND TERMINATION
The Employer may terminate with immediate effect without notice, cause, or payment. The Employee must provide six months' notice. Disputes must be resolved in a forum selected solely by the Employer after a dispute arises.

Signed by: Morgan Vale`,
  },
];
