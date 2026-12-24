-- GO-LIVE FIXES (24 Dec 2026) — Supabase → SQL Editor → paste all → Run. Safe to re-run.
--  1+2) Final legal pages: Privacy Policy, Terms & Conditions, Publishing
--       Agreement (incl. 48-hour refund + full upfront payment)
--  3)   "3 weeks" → "from 3 weeks" (only Starter is 3 weeks)
--  4)   "30+ years" → "30+ years of combined founder experience" (matches About)
UPDATE site_content
SET value = jsonb_set(jsonb_set(jsonb_set(value,
      '{privacy,body}', to_jsonb($legal$Effective date: 24 December 2026

This Privacy Policy explains how Cursive Publishing ("Cursive", "we", "us"), an imprint of OakBridge Publishing Private Limited, collects, uses, shares and protects your personal data when you visit cursivepublishing.com or use our publishing services. We process personal data in line with the Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.

1. Who we are. Cursive Publishing is operated by OakBridge Publishing Private Limited, 934, 9th Floor, Tower B3, Spaze iTech Park, Sohna–Gurgaon Road, Sector 49, Gurugram, Haryana 122018, India. For any privacy question, write to info@cursivepublishing.com.

2. Information we collect. (a) Account details: your name, email address and password (stored only in encrypted form), or your Google profile name and email if you sign in with Google. (b) Order details: billing and shipping name, address, phone number and GSTIN (if provided). (c) Your work: manuscripts, sample chapters, cover briefs, proofs, book preferences and files you upload. (d) Communications: enquiries, Project Workspace messages, support requests and emails with our team. (e) Payment information: payments are processed by Razorpay; we receive the payment status and reference, but never your full card, UPI or bank credentials. (f) Technical data: IP address, device and browser type, pages visited and cookie identifiers, used for security and, with your consent, analytics.

3. How we use your information. To create and secure your account; to deliver the services in your plan (editing, design, ISBN, printing, distribution and marketing); to process payments and issue GST tax invoices; to send service messages such as verification codes, order updates, proofs and notifications; to answer enquiries and requests; to pay royalties and send sales statements; to protect the site against fraud, spam and bots; to improve our website and services; and to meet our legal, tax and accounting obligations. We send newsletters and marketing emails only if you subscribe, and you can unsubscribe at any time.

4. Consent. By using our website and services you consent to the processing described in this policy. Where we rely on your consent, you may withdraw it at any time by writing to info@cursivepublishing.com; this does not affect processing already carried out, but we may be unable to continue services that depend on it.

5. Who we share it with. We do not sell your personal data. We share it only as needed with: (a) service providers who run our platform on our behalf, such as website hosting and database services, Razorpay (payments), our email delivery provider, Google (if you choose Google sign-in), and analytics and error-monitoring tools; (b) printers, distributors and retail platforms such as Amazon, Flipkart and Kindle, to the extent needed to publish and sell your book; (c) companies in the OakBridge Publishing group that help deliver your services; and (d) authorities, courts or advisers where required by law or to protect our legal rights.

6. Your manuscript. Your unpublished work is treated as confidential. Only the people working on your book can access it, and it is used only to deliver the services you have ordered.

7. Cookies. We use essential cookies to keep the site working and you signed in. Analytics cookies are used only if you accept them in our cookie banner; you can decline them and the site will still work.

8. Data storage and transfers. Some of our service providers may store or process data on servers outside India. We use providers with recognised security standards, and we transfer data only as permitted under Indian law.

9. How long we keep it. We keep account data while your account is active. Order records, invoices and royalty records are kept for as long as Indian tax and company law requires (currently up to eight years). Sample chapters sent for a free assessment are deleted once they are no longer needed. You may ask us to delete your account at any time, subject to these legal requirements.

10. Security. We use encrypted connections (HTTPS), access controls, email verification, bot protection and private, access-restricted file storage. No method of transmission or storage is completely secure, but we work to protect your data and will notify you and the authorities of a personal data breach as required by law.

11. Your rights. You may ask to access a summary of your personal data, correct or update it, erase it, withdraw consent, nominate another person to exercise your rights in the event of death or incapacity, and raise a grievance. Write to info@cursivepublishing.com from the email linked to your account; we may need to verify your identity.

12. Children. Our services are intended for people aged 18 or over. A minor may publish with us only through a parent or legal guardian, who must create the account and consent on the minor's behalf.

13. Grievance Officer. For any concern about how your personal data is handled, contact our Grievance Officer at OakBridge Publishing Private Limited, 934, 9th Floor, Tower B3, Spaze iTech Park, Sohna–Gurgaon Road, Sector 49, Gurugram, Haryana 122018, India, email info@cursivepublishing.com. We aim to acknowledge complaints within 48 hours and resolve them within 30 days. If you are not satisfied, you may approach the Data Protection Board of India.

14. Changes to this policy. We may update this policy from time to time. The latest version is always on this page, with its effective date; significant changes will be notified by email or on the website.$legal$::text)),
      '{terms,body}', to_jsonb($legal$Effective date: 24 December 2026

These Terms & Conditions ("Terms") govern your use of cursivepublishing.com and the publishing services offered by Cursive Publishing, an imprint of OakBridge Publishing Private Limited ("Cursive", "we", "us"). By using our website, creating an account or placing an order, you agree to these Terms. If you do not agree, please do not use our website or services.

1. Eligibility. You must be at least 18 years old and able to enter into a binding contract. A minor may publish with us only through a parent or legal guardian.

2. Your account. You are responsible for the accuracy of your account details, for keeping your password confidential, and for all activity under your account. Tell us at once at info@cursivepublishing.com if you suspect unauthorised use.

3. Our services. We provide self-publishing services including manuscript assessment, editing, cover and interior design, ISBN, printing, eBook publishing, distribution and marketing support, as described in the plan or quotation you select. The exact deliverables are those listed for your plan at the time of purchase. The Publishing Agreement forms part of these Terms for every order.

4. Prices, payment and taxes. Prices are shown in Indian Rupees and exclude GST, which is added at checkout (currently 18%). The full fee for your plan, and for any add-on or quoted service, is payable upfront at the time of ordering; work begins only after your payment is confirmed. Payments are processed securely by Razorpay, and a GST tax invoice is emailed to you.

5. Refunds and cancellation. You may cancel your order and receive a full refund if you request it in writing within 48 hours of making the payment. After 48 hours, fees are non-refundable. Approved refunds are made to the original payment method, normally within 7–10 working days. Full details are in clause 5 of the Publishing Agreement.

6. Your content. You keep full ownership and copyright of your work. You confirm that your work is original or that you hold all necessary rights, and that it does not infringe anyone's rights or break any law. Content containing abusive language, profanity, sexually explicit material, material that hurts religious sentiments, or that defames any person, community, India or any other country will be thoroughly reviewed and may be declined.

7. Acceptable use. You agree not to misuse the website, including by attempting unauthorised access, uploading malicious code, scraping content, using bots or automated tools to submit forms, or using the site for any unlawful purpose.

8. Our intellectual property. The website, its design, text, graphics, logos, the Cursive name and the OakBridge name belong to us or our licensors and may not be copied or used without our written permission.

9. Third-party platforms. Books distributed through Amazon, Flipkart, Kindle and other platforms are subject to those platforms' own terms, policies, timelines, geographical coverage and fees, which are outside our control.

10. No guarantee of sales. We work to make your book visible and available, but we do not guarantee any number of sales, reviews, rankings or earnings.

11. Limitation of liability. To the extent permitted by law, we are not liable for any indirect, incidental or consequential loss, including loss of profits, data or reputation. Our total liability for any claim relating to a service is limited to the fees you paid for that service.

12. Indemnity. You agree to compensate us for any loss, claim or expense arising from content you supply or from your breach of these Terms.

13. Suspension and termination. We may suspend or close an account that breaches these Terms or the Publishing Agreement, or that is used fraudulently.

14. Governing law and jurisdiction. These Terms are governed by the laws of India. Any dispute will first be discussed in good faith; failing resolution within 30 days, the courts at Gurugram, Haryana will have exclusive jurisdiction.

15. Changes. We may update these Terms from time to time. The version in force when you place an order applies to that order.

16. Contact. OakBridge Publishing Private Limited, 934, 9th Floor, Tower B3, Spaze iTech Park, Sohna–Gurgaon Road, Sector 49, Gurugram, Haryana 122018, India. Email info@cursivepublishing.com · Phone +91 88003 37299.$legal$::text)),
      '{publishingAgreement,body}', to_jsonb($legal$Effective date: 24 December 2026

This Publishing Agreement ("Agreement") is between OakBridge Publishing Private Limited, publishing as Cursive Publishing ("Cursive", "we", "us"), and you, the author or rights holder placing the order ("Author", "you"). It applies to every order placed on cursivepublishing.com and takes effect when you accept it at checkout. Your plan, any add-ons and any written quotation form part of this Agreement.

1. Your rights and ownership. You keep full ownership and copyright of your work at all times. You grant Cursive a non-exclusive, worldwide licence, for the term of this Agreement, to edit, design, format, produce, publish, distribute, market and sell your work in the formats and channels included in your plan. We will not license your work to anyone else, or create derivative works, without your written consent.

2. Services and timelines. We will provide the services and deliverables listed for your plan at the time of purchase. Timelines are estimates that start when we receive your final manuscript and confirmed payment; publication takes from 3 weeks on the Starter plan and longer on other plans. Timelines pause while we wait for your materials, approvals or feedback.

3. ISBN and publisher details. Where your plan includes an ISBN, Cursive will allocate it for the edition we publish, with Cursive Publishing shown as the publisher. A new edition or a different format may need a new ISBN.

4. Fees and upfront payment. The full fee for your plan, plus GST, is payable upfront at checkout. Work begins only after your payment is confirmed. Add-ons, extra revision rounds and any services outside your plan are quoted separately and are also payable in full before that work begins. A GST tax invoice is issued for every payment.

5. Refunds and cancellation. You may cancel your order and receive a full refund of the amount paid if you request it in writing within 48 hours of making the payment, by emailing info@cursivepublishing.com or raising a request from My Account. After 48 hours, fees are non-refundable, because editorial, design and production resources are allocated to your book from that point. Approved refunds are made to the original payment method, normally within 7–10 working days.

6. Your responsibilities. You will supply a complete, final manuscript and any images or materials in the agreed formats; respond to queries and review proofs promptly; and confirm that you have the rights to all text, images and other material you provide.

7. Author warranties and content standards. You confirm that your work is original or that you hold all necessary rights; that it does not infringe any copyright, trademark, privacy or other right; and that it is not unlawful, obscene or defamatory. Manuscripts containing abusive language, profanity, sexually explicit remarks, material against any religion, or content defaming any person, India or any other country will be thoroughly reviewed and may be declined or require changes. You agree to compensate Cursive for any loss, claim or expense arising from a breach of these warranties.

8. Proofs and approvals. You are responsible for checking and approving every proof before production. Once you approve a proof, Cursive is not responsible for errors in the approved content. Changes requested after approval, or beyond the revision rounds in your plan, may be charged separately.

9. Book price and royalties. The selling price (MRP) is agreed with you before publication. Print royalty is the percentage of net sales stated for your plan, where net sales means the MRP less the retailer's or distributor's commission, printing cost and GST. eBook royalty is 100% of net receipts. Royalty statements are issued quarterly on the Starter and Elevate plans and annually on the Professional and Custom plans, and royalties are paid by bank transfer after each statement, less any tax deductible at source. You must provide your PAN and bank details to receive payment.

10. Author copies. You may buy additional copies at a discount: 35% off the MRP on the Starter plan, and 35% off paperback and 40% off hardback copies on other plans. Shipping is charged at actuals.

11. Distribution and marketing. Distribution and marketing support are provided as listed for your plan. Availability, listing times and pricing on Amazon, Flipkart, Kindle and other platforms are subject to those platforms' terms. Cursive does not guarantee any level of sales, rankings, reviews or earnings.

12. Term and termination. This Agreement continues until either party ends it with 30 days' written notice. Cursive may end it immediately if you breach clause 7 or any other material term. On termination we will stop printing and request removal of your book from sales channels within a reasonable time (some platforms take longer to delist), and we will pay any royalties due up to the termination date. Fees already paid are refundable only as set out in clause 5.

13. Confidentiality. We treat your unpublished manuscript and personal information as confidential and use them only to deliver your services, as described in our Privacy Policy.

14. Limitation of liability. To the extent permitted by law, Cursive is not liable for any indirect or consequential loss, including loss of profits or opportunity. Our total liability under this Agreement is limited to the fees you have paid for the services concerned.

15. Governing law and disputes. This Agreement is governed by the laws of India. Both parties will first try to resolve any dispute through good-faith discussion; if it is not resolved within 30 days, the courts at Gurugram, Haryana will have exclusive jurisdiction.

16. Entire agreement. This Agreement, together with your plan details, any written quotation, our Terms & Conditions and our Privacy Policy, is the entire agreement between us for your order. Any change must be agreed in writing (email is sufficient).

Questions about this Agreement? Write to info@cursivepublishing.com or call +91 88003 37299.$legal$::text)),
    updated_at = now()
WHERE key = 'pages';

-- 3) How It Works headline + stat
UPDATE site_content
SET value = jsonb_set(value, '{heading}', to_jsonb('From manuscript to bookshelf, starting from 3 weeks'::text))
            || CASE WHEN jsonb_typeof(value->'stats') = 'array' THEN jsonb_build_object('stats', (
                 SELECT jsonb_agg(CASE WHEN st->>'value' ~* '^~?\s*3\s*weeks?$'
                                       THEN st || jsonb_build_object('value', 'From 3 weeks', 'label', 'time to publish (Starter plan)')
                                       ELSE st END ORDER BY ord)
                 FROM jsonb_array_elements(value->'stats') WITH ORDINALITY AS x(st, ord)))
               ELSE '{}'::jsonb END,
    updated_at = now()
WHERE key = 'milestones';

-- 4) "30+ years" wording: hero card title, footer tagline, video subtitle
UPDATE site_content
SET value = jsonb_set(value, '{cards}', (
      SELECT jsonb_agg(CASE WHEN card->>'title' ~* '^30\+?\s*years'
                            THEN card || jsonb_build_object('title', '30+ Years of Combined Founder Experience')
                            ELSE card END ORDER BY ord)
      FROM jsonb_array_elements(value->'cards') WITH ORDINALITY AS x(card, ord))),
    updated_at = now()
WHERE key = 'hero';

UPDATE site_content
SET value = jsonb_set(value, '{tagline}', to_jsonb('Transforming manuscripts into professionally published books, backed by 30+ years of combined founder experience.'::text)),
    updated_at = now()
WHERE key = 'footer' AND value->>'tagline' ILIKE '%30+ years%';

UPDATE site_content
SET value = jsonb_set(value, '{overlaySubtitle}', to_jsonb('See how our founders’ 30+ years of combined experience makes the difference'::text)),
    updated_at = now()
WHERE key = 'video' AND value->>'overlaySubtitle' ILIKE '%30+ years%';

-- Check: no placeholder left, and the refund rule is in the agreement.
SELECT (value::text ILIKE '%placeholder text%') AS placeholder_left,
       (value->'publishingAgreement'->>'body' ILIKE '%within 48 hours%') AS refund_48h,
       (value->'publishingAgreement'->>'body' ILIKE '%payable upfront%') AS upfront_payment
FROM site_content WHERE key = 'pages';

SELECT (SELECT value->>'heading' FROM site_content WHERE key = 'milestones')            AS how_it_works_heading,
       (SELECT value->'stats'->0->>'value' FROM site_content WHERE key = 'milestones')   AS first_stat,
       (SELECT value->'cards'->0->>'title' FROM site_content WHERE key = 'hero')         AS experience_card,
       (SELECT value->>'tagline' FROM site_content WHERE key = 'footer')                 AS footer_tagline;
