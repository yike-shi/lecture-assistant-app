/**
 * Flashcards and "My activity" are hidden for the current release: there are no flashcards
 * yet, and My activity does not count the shared notes, so it would show only zeros.
 * Build with NEXT_PUBLIC_STUDY_FEATURES=on to bring them back (CI and the tests do).
 */
export const STUDY_FEATURES = process.env.NEXT_PUBLIC_STUDY_FEATURES === "on";
