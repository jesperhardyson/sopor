"""Ett nedlagt område: ärendet under Reparationer och flödet som väljer det nya området."""

import copy
import json
from pathlib import Path

import pytest
from custom_components.sopor.const import DOMAIN
from homeassistant.components.repairs import repairs_flow_manager
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

NORR = {
    "id": "trakt-11",
    "name": "Avesta norr",
    "label": "Område 4 norr",
    "day": "Måndag, jämn vecka",
    "url": "https://sopor.hardyson.se/api/v1/adress/uppsala/trakt-11",
}
SODER = {
    "id": "trakt-12",
    "name": "Avesta söder",
    "label": None,
    "day": "Tisdag, udda vecka",
    "url": "https://sopor.hardyson.se/api/v1/adress/uppsala/trakt-12",
}
OMRADE_MEDDELANDE = {
    "id": "omrade-2028-trakt-4",
    "title": "Välj nytt område",
    "text": "Från 1 januari 2028 delas område 4. Välj ditt nya område.",
    "url": None,
    "validFrom": "2026-10-01",
    "validTo": "2027-12-31",
}
KALLANS_MEDDELANDE = {
    "id": "nya-rutter-2026",
    "title": "Hämtrutterna läggs om",
    "text": "Schemat kan bli fel.",
    "url": None,
    "validFrom": "2026-10-01",
    "validTo": "2026-12-31",
}
TRANSLATIONS = Path(__file__).parents[3] / "custom_components" / "sopor" / "translations"


def _nedlagt(schedule: dict) -> dict:
    schedule = copy.deepcopy(schedule)
    schedule["area"] = {"day": "Torsdag", "label": "Område 4", "retiredOn": "2028-01-01", "replacedBy": [NORR, SODER]}
    schedule["messages"] = [KALLANS_MEDDELANDE, OMRADE_MEDDELANDE]
    return schedule


@pytest.fixture
def schedule_json(schedule_json):
    return _nedlagt(schedule_json)


def _arende(hass, entry):
    return ir.async_get(hass).async_get_issue(DOMAIN, f"area_retired_{entry.entry_id}")


async def test_arendet_finns_medan_omradet_har_efterfoljare(hass, setup_entry):
    issue = _arende(hass, setup_entry)
    assert issue is not None
    assert issue.is_fixable
    assert issue.severity == ir.IssueSeverity.WARNING
    assert issue.translation_key == "area_retired"
    assert issue.data == {"entry_id": setup_entry.entry_id}

    coordinator = setup_entry.runtime_data
    coordinator.async_set_updated_data({**coordinator.data, "area": None})
    assert _arende(hass, setup_entry) is None


async def test_omradets_meddelande_blir_inget_eget_arende(hass, setup_entry):
    issues = ir.async_get(hass)
    assert issues.async_get_issue(DOMAIN, "message_uppsala_nya-rutter-2026") is not None
    assert issues.async_get_issue(DOMAIN, "message_uppsala_omrade-2028-trakt-4") is None


async def _starta_flodet(hass, entry):
    assert await async_setup_component(hass, "repairs", {})
    manager = repairs_flow_manager(hass)
    return manager, await manager.async_init(DOMAIN, data={"issue_id": f"area_retired_{entry.entry_id}"})


async def test_flodet_visar_efterfoljarna_och_byter_omrade(hass, setup_entry, aioclient_mock, schedule_json):
    manager, result = await _starta_flodet(hass, setup_entry)
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "omrade"
    options = result["data_schema"].schema["omrade"].config["options"]
    assert [(o["value"], o["label"]) for o in options] == [
        ("trakt-11", "Avesta norr – Område 4 norr – Måndag, jämn vecka"),
        ("trakt-12", "Avesta söder – Tisdag, udda vecka"),
    ]

    nytt = json.loads((Path(__file__).parent / "fixtures" / "adress.json").read_text(encoding="utf-8"))
    aioclient_mock.get(NORR["url"], json=nytt)
    result = await manager.async_configure(result["flow_id"], {"omrade": "trakt-11"})
    await hass.async_block_till_done()

    assert result["type"] is FlowResultType.CREATE_ENTRY
    entry = hass.config_entries.async_get_entry(setup_entry.entry_id)
    assert entry.data["url"] == NORR["url"]
    assert entry.data["id"] == "trakt-11"
    assert entry.data["street"] == "Avesta norr"
    assert entry.data["detail"] == "Måndag, jämn vecka · Område 4 norr"
    assert entry.unique_id == "uppsala/trakt-11"
    assert entry.title == "Avesta norr, Uppsala kommun"
    assert entry.runtime_data.data["address"] == nytt["address"]
    assert _arende(hass, entry) is None


async def test_flodet_avbryts_nar_det_nya_omradet_redan_finns(hass, setup_entry):
    MockConfigEntry(domain=DOMAIN, unique_id="uppsala/trakt-11", data={"source": "uppsala"}).add_to_hass(hass)
    manager, result = await _starta_flodet(hass, setup_entry)
    result = await manager.async_configure(result["flow_id"], {"omrade": "trakt-11"})
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "already_configured"
    assert _arende(hass, setup_entry) is not None
    assert setup_entry.data["url"] != NORR["url"]


@pytest.mark.parametrize("locale", ["sv", "en"])
def test_oversattningen_har_arendet_och_flodet(locale):
    issue = json.loads((TRANSLATIONS / f"{locale}.json").read_text(encoding="utf-8"))["issues"]["area_retired"]
    assert "{title}" in issue["title"]
    assert issue["fix_flow"]["step"]["omrade"]["data"]["omrade"]
    assert issue["fix_flow"]["abort"]["already_configured"]
    assert issue["fix_flow"]["abort"]["not_loaded"]
