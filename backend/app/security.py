from pwdlib import PasswordHash

# Uses Argon2id (modern FastAPI recommended default; avoids passlib+bcrypt Python 3.12 issues).
_password_hasher = PasswordHash.recommended()


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return _password_hasher.verify(plain_password, password_hash)
