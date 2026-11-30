"""Print the SHA-256 fingerprint of a frozen experiment configuration."""
import argparse
import hashlib
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("config")
    args = parser.parse_args()
    path = Path(args.config)
    payload = path.read_bytes().replace(b"\r\n", b"\n").replace(b"\r", b"\n")
    print(hashlib.sha256(payload).hexdigest())


if __name__ == "__main__":
    main()
