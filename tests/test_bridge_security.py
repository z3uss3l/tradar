import importlib.util
import pathlib
import unittest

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

    def test_provider_fetch_is_https_and_host_allowlisted(self):
        for url in (
            "http://query1.finance.yahoo.com/v8/finance/chart/SPY",
            "https://evil.example/data",
            "https://user@stooq.com/q/d/l/?s=spy.us&i=d",
            "https://stooq.com:444/q/d/l/?s=spy.us&i=d",
        ):
            with self.subTest(url=url):
                with self.assertRaises(bridge.BridgeError):
                    bridge.fetch_url(url)

    def test_provider_redirects_are_never_followed(self):
        handler = bridge.NoRedirectHandler()
        request = bridge.urllib.request.Request("https://query1.finance.yahoo.com/data")
        self.assertIsNone(handler.redirect_request(
            request, None, 302, "Found", {}, "https://127.0.0.1/admin"
        ))

    def test_host_header_is_bound_to_loopback_names_and_configured_port(self):
        self.assertTrue(bridge.allowed_host("127.0.0.1:8765", 8765))
        self.assertTrue(bridge.allowed_host("localhost:8765", 8765))
        self.assertFalse(bridge.allowed_host("evil.example:8765", 8765))
        self.assertFalse(bridge.allowed_host("127.0.0.1:8766", 8765))
        self.assertFalse(bridge.allowed_host("127.0.0.1", 8765))


if __name__ == "__main__":
    unittest.main()
