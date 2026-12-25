import importlib.util
import pathlib
import unittest
import urllib.request

MODULE_PATH = pathlib.Path(__file__).resolve().parents[1] / "quanttrend_bridge.py"
SPEC = importlib.util.spec_from_file_location("quanttrend_bridge", MODULE_PATH)
bridge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bridge)


class BridgeSecurityTests(unittest.TestCase):
    def test_only_explicit_origins_are_allowed(self):
        self.assertTrue(bridge.allowed_origin("https://trade.erdgebunden.de"))
        self.assertTrue(bridge.allowed_origin("http://localhost"))
        self.assertTrue(bridge.allowed_origin("http://127.0.0.1:8765"))
        self.assertFalse(bridge.allowed_origin("null"))
        self.assertFalse(bridge.allowed_origin("https://localhost:8765"))
        self.assertFalse(bridge.allowed_origin("https://evil.example"))
        self.assertFalse(bridge.allowed_origin("http://127.0.0.1:99999"))

    def test_host_header_is_bound_to_loopback_names_and_configured_port(self):
        self.assertTrue(bridge.allowed_host("127.0.0.1:8765", 8765))
        self.assertTrue(bridge.allowed_host("localhost:8765", 8765))
        self.assertFalse(bridge.allowed_host("evil.example:8765", 8765))
        self.assertFalse(bridge.allowed_host("127.0.0.1:8766", 8765))
        self.assertFalse(bridge.allowed_host("127.0.0.1", 8765))

    def test_provider_redirects_are_not_followed(self):
        handler = bridge.RejectRedirectHandler()
        request = urllib.request.Request("https://query1.finance.yahoo.com/")
        self.assertIsNone(handler.redirect_request(
            request, None, 302, "Found", {}, "https://127.0.0.1/admin"
        ))

    def test_provider_url_is_limited_to_fixed_https_hosts(self):
        with self.assertRaises(bridge.BridgeError):
            bridge.fetch_url("http://127.0.0.1:8765/admin")
        with self.assertRaises(bridge.BridgeError):
            bridge.fetch_url("https://evil.example/data")
        with self.assertRaises(bridge.BridgeError):
            bridge.fetch_url("https://query1.finance.yahoo.com:443/data")

    def test_duplicate_daily_bars_are_rejected(self):
        row = {"date": "2026-12-24", "open": 100, "high": 101, "low": 99, "close": 100, "volume": 10}
        with self.assertRaisesRegex(bridge.BridgeError, "Doppelter Provider-Bar"):
            bridge.validate_bars([row, dict(row)])


if __name__ == "__main__":
    unittest.main()
