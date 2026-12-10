from slowapi import Limiter
from slowapi.util import get_remote_address

# Shared in-memory rate limiter for auth and upload abuse protection.
# Can be toggled via Settings.rate_limit_enabled (e.g. for isolated unit tests)
# or backed by Redis in multi-replica production deployments via storage_uri.
limiter = Limiter(key_func=get_remote_address)
