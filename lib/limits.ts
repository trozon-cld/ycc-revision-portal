// Length limits shared by form fields (maxLength) and the server checks (no imports: safe in forms).
export const TITLE_MAX_LENGTH = 120; // sections, chapters and pages
export const TEST_TYPE_NAME_MAX_LENGTH = 100; // test types and test areas
export const BOOKING_URL_MAX_LENGTH = 500; // a test area's booking link
export const ALT_TEXT_MAX_LENGTH = 300; // picture descriptions
export const FAQ_QUESTION_MAX_LENGTH = 200; // General queries
export const FAQ_ANSWER_MAX_LENGTH = 3000;
export const FAQ_MAX_ITEMS = 100;
// Support contact details (General queries).
export const SUPPORT_EMAIL_MAX_LENGTH = 255;
export const SUPPORT_PHONE_MAX_LENGTH = 40;
export const SUPPORT_HOURS_MAX_LENGTH = 120;
export const SUPPORT_NOTE_MAX_LENGTH = 500;
// Office network (Superadmin): addresses Admins may work from.
export const OFFICE_ADDRESS_MAX_COUNT = 20;
export const OFFICE_ADDRESS_MAX_LENGTH = 64;
export const OFFICE_LABEL_MAX_LENGTH = 60;
// Unusual candidate sign-ins: flagged at this many different addresses and devices within `days`; red once
// flagged again after `warningsForRed` warnings.
export const SIGNIN_FLAG = { addresses: 6, devices: 4, days: 7, warningsForRed: 3 };
