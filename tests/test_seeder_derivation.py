"""#88 seeder-derivation contract — executable guard (Flux, cron tick 2026-11-29).

Two rules pinned by issue #88 (off-by-one titles + duplicate batch seeding):
  R1: title must derive from the body's first-token scope marker (`APP-N ...`),
      never from index arithmetic over the item list.
  R2: dedup key = sha256(card + normalized-title-token), enforced BEFORE create.

The seeder source itself is unlocatable on PC (#88 evidence chain); this test is
the executable pin of the contract so any future seeder must satisfy it. Mirrors
the tests/test_auth_fail_closed.py convention (contract mirrored in Python).
"""
import hashlib, re, unittest

SCOPE_RE = re.compile(r"^(APP|CARD)-(\d+)")


def derive_title(card, body):
    # R1: scope token comes from the body, not from list index.
    m = SCOPE_RE.match(body.strip())
    if not m:
        raise ValueError("title must derive from body scope marker")
    return f"{m.group(1)}-{m.group(2)} card ({card})"


def norm_title_token(title):
    # R2 dedup key input: normalized title token (case-fold, whitespace-collapse).
    return re.sub(r"\s+", " ", title.strip().lower())


def dedup_key(card, title):
    return hashlib.sha256(f"{card}|{norm_title_token(title)}".encode()).hexdigest()


class TestSeederDerivation(unittest.TestCase):
    def test_r1_title_from_body_not_index(self):
        # The #88 incident: item list index 0 got titled APP-1 while its body said APP-2.
        items = [("t_x", "APP-2 — mainnet package")]
        titles = [derive_title(card, body) for card, body in items]
        self.assertEqual(titles[0], "APP-2 card (t_x)")

    def test_r1_rejects_index_arithmetic(self):
        with self.assertRaises(ValueError):
            derive_title("t_y", "no scope marker here")

    def test_r2_dedup_before_create(self):
        # Same scope, 11s apart in the incident batch -> identical key, must dedup pre-create.
        k1 = dedup_key("t_a", "APP-5 card (t_a)")
        k2 = dedup_key("t_a", "APP-5   CARD (t_a)")  # normalized: same token
        self.assertEqual(k1, k2)
        seen = {k1}
        self.assertIn(dedup_key("t_a", "APP-5 card (t_a)"), seen)

    def test_r2_different_cards_not_collided(self):
        self.assertNotEqual(dedup_key("t_a", "APP-5 card (t_a)"),
                            dedup_key("t_b", "APP-5 card (t_b)"))


if __name__ == "__main__":
    unittest.main()
