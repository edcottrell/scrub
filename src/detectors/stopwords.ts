/**
 * Title Case words that are rarely part of a person's name. Leading and trailing
 * stopwords are trimmed from a Title Case run before it is considered name-like.
 */
export const DEFAULT_STOPWORDS: readonly string[] = [
  // sentence starters, pronouns, conjunctions
  'A', 'An', 'And', 'As', 'At', 'But', 'By', 'For', 'From', 'He', 'Her', 'His', 'How', 'I', 'If', 'In',
  'Is', 'It', 'Its', 'My', 'No', 'Not', 'Of', 'On', 'Or', 'Our', 'She', 'So', 'That', 'The', 'Their',
  'Then', 'There', 'These', 'They', 'This', 'Those', 'To', 'We', 'What', 'When', 'Where', 'Which',
  'Who', 'Why', 'With', 'You', 'Your', 'Yes', 'All', 'Any', 'Each', 'Some', 'Please', 'Note', 'Also',
  // sentence openers that often precede a comma ("However, John said")
  'However', 'Meanwhile', 'Otherwise', 'Therefore', 'Finally', 'Anyway', 'Again', 'Still', 'Instead',
  'Unfortunately', 'Fortunately', 'Actually', 'Basically', 'Honestly', 'Sorry', 'Okay', 'Ok', 'Well', 'Now',
  'First', 'Second', 'Third', 'Next', 'Later', 'Afterward', 'Afterwards', 'Additionally', 'Furthermore',
  'Moreover', 'Similarly', 'Overall', 'Otherwise', 'Ideally', 'Hopefully', 'Thankfully', 'Interestingly',
  // correspondence
  'Dear', 'Hi', 'Hello', 'Hey', 'Thanks', 'Thank', 'Regards', 'Best', 'Sincerely', 'Cheers', 'Kind',
  'Warm', 'Respectfully', 'Re', 'Fwd', 'Fw', 'Subject', 'Sent', 'Cc', 'Bcc', 'Attn', 'Attention',
  // honorifics and suffixes
  'Mr', 'Mrs', 'Ms', 'Miss', 'Mx', 'Dr', 'Prof', 'Sir', 'Madam', 'Jr', 'Sr', 'Esq', 'II', 'III',
  // time
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February',
  'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Today', 'Tomorrow', 'Yesterday', 'Date', 'Time',
  // document and form vocabulary
  'Name', 'Full', 'First', 'Last', 'Middle', 'Member', 'Patient', 'Insured', 'Subscriber', 'Claim',
  'Claims', 'Policy', 'Plan', 'Group', 'Number', 'Account', 'Address', 'Phone', 'Email', 'Mobile',
  'Fax', 'Street', 'Avenue', 'Road', 'Drive', 'Lane', 'Suite', 'Apt', 'Floor', 'Box', 'City', 'State',
  'Zip', 'Postal', 'Code', 'Postcode', 'County', 'License', 'Plate', 'Serial', 'Vehicle', 'Device', 'Valid', 'Thru', 'Expires', 'Expiration', 'Total', 'Amount', 'Balance', 'Due', 'Paid', 'Payment', 'Billing', 'Billed',
  'Statement', 'Invoice', 'Service', 'Services', 'Provider', 'Customer', 'Support', 'Team', 'Department',
  'Office', 'Center', 'Hospital', 'Clinic', 'Medical', 'Health', 'Insurance', 'Benefits', 'Coverage',
  'Inc', 'LLC', 'LLP', 'Corp', 'Co', 'Company', 'University', 'School', 'Bank', 'Status', 'Type',
  'Summary', 'Details', 'Description', 'Notes', 'Information', 'Info', 'Contact', 'Signature',
  'Page', 'Section', 'Table', 'Figure', 'Exhibit', 'Agreement', 'Terms', 'Privacy', 'Notice',
  'Click', 'Here', 'Log', 'Sign', 'Login', 'Password', 'Username', 'User', 'Admin', 'New', 'Old',
  'Open', 'Closed', 'Pending', 'Approved', 'Denied', 'Received', 'Submitted', 'Reference',
];
