import bcrypt from 'bcryptjs';
const ROUNDS = 10;

// Compared against when the email does not exist, so a wrong email
// takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('no-such-user', ROUNDS);

export function hashPassword(password) {
  return bcrypt.hash(password, ROUNDS);
}

export function checkPassword(password, hash) {
  return bcrypt.compare(password, hash || DUMMY_HASH);
}