# Restaurant tax reporting checklist

TAX_REPORTS is available for explicit configuration. The catalog migration grants nothing. Commercial activation remains gated on qualified review of the actual jurisdiction and business. All examples and browser fixtures are fictional.

## Before accepting orders

- Confirm the legal entity, registration, jurisdiction identifier, supported currencies, fiscal day, rate, included or additional tax, category, rounding and invoice format with the responsible accountant. Verify terms, consent, retention, numbering, credit treatment, e-invoicing, recoverability and reporting requirements with qualified advisers. Record their approval references privately.
- Approve the [accounting cutover](ACCOUNTING.md) first. In Journal desk → Policies and exceptions, enter a version effective today or later in the frozen local zone. Rates are integer basis points. STANDARD requires a positive rate. ZERO and EXEMPT require zero and remain separate classifications. Choose a numbering prefix. A different tax-authorized approver must confirm with recent MFA.
- One approved order-wide classification applies per effective date. The latest applicable approved version wins. Do not enable mixed-rate menus, per-item exemptions, currencies or workflows needing additional tax rules until explicitly supported and reviewed. Ensure uninterrupted grants and effective policy coverage. Missing configuration leaves new orders unclassified. Review these before posting. A catalog grant alone creates no statutory rate.

## Calculation and document review

Use exact currency minor units. For inclusive price P at rate B, tax equals rounded P × B / (10000 + B). Exclusive tax uses P × B / 10000. HALF_UP rounds ties upward and DOWN truncates nonnegative amounts. Exclusive increases require the customer or waiter to confirm the new total. Check the order snapshot for the original amount, base, policy ID, day, rate, classification, rounding, tax and final amount. Verify existing orders remain unchanged after a new version.

An order or draft is provisional. Posting a classified completed sale creates an internal approved invoice record. An acknowledged late discrepancy creates a credit note only when posted. Credit tax equals rounded cumulative credit share of original tax less already credited tax. Numbers combine the policy prefix and tenant sequence under the posting lock. Keep related source, journal and original registration evidence. Avoid deleting or renumbering documents. These are internal review documents. Complete any additional local fiscal document, signing and delivery obligations separately.

## At period end

1. In Tax reports choose an inclusive range and currency. Compare taxable bases and sales tax on posted sales, credited bases and tax, and supplier input tax by category with the ledger. This view measures recognition on sales, independent of collection. Review 220, 130 and 131 separately. Obtain supporting tax evidence before selecting recoverability on an invoice. Require independent approval. Voids offset the original treatment.
2. Review missing snapshots in Historical review. Separate unresolved legacy evidence, unclassified sales and open exceptions. Reconcile credit notes to approved cases, liabilities and subsequent payment evidence. Compare document numbers and retain each export page securely.
3. Obtain accountant sign-off before external use. Validate jurisdiction-specific reporting dates, permitted offsets, paper or electronic output and archival. This application makes no filing, submission or claim of compliance.
