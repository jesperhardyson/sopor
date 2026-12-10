"""Reparationen för ett nedlagt område: användaren väljer ett av områdena som ersätter det."""

from typing import Any

import probatio
from homeassistant.components.repairs import RepairsFlow, RepairsFlowResult
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.selector import (
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
)

from .api import SearchHit, Successor
from .const import DOMAIN
from .coordinator import SoporConfigEntry, store_for
from .logic import hit_title, successor_label, successors


def _hit(entry: SoporConfigEntry, successor: Successor) -> SearchHit:
    """Efterföljaren i samma form som en träff från /omraden, så att posten ser ut som om den lagts till där."""
    detail = " · ".join(part for part in (successor["day"], successor["label"]) if part) or None
    return SearchHit(
        id=successor["id"],
        street=successor["name"],
        locality="",
        kommun=entry.data["kommun"],
        source=entry.data["source"],
        detail=detail,
        url=successor["url"],
        notice=None,
        areasUrl=None,
    )


class AreaRetiredFlow(RepairsFlow):
    """Välj aldrig åt användaren: Sopor vet inte var användaren bor."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> RepairsFlowResult:
        # Flödet startas med ärendets id som indata, så valet är ett eget steg
        return await self.async_step_omrade()

    async def async_step_omrade(self, user_input: dict[str, Any] | None = None) -> RepairsFlowResult:
        entry: SoporConfigEntry | None = self.hass.config_entries.async_get_entry(self.data["entry_id"])
        if entry is None or entry.state is not ConfigEntryState.LOADED or entry.runtime_data.data is None:
            return self.async_abort(reason="not_loaded")
        choices = successors(entry.runtime_data.data)
        if user_input is not None:
            hit = _hit(entry, next(s for s in choices if s["id"] == user_input["omrade"]))
            unique_id = f"{hit['source']}/{hit['id']}"
            if any(e.unique_id == unique_id for e in self.hass.config_entries.async_entries(DOMAIN)):
                return self.async_abort(reason="already_configured")
            # Det gamla svaret får inte jämföras med det nya områdets (då avfyras "Schemat ändrades")
            await store_for(self.hass, entry.entry_id).async_remove()
            ir.async_delete_issue(self.hass, DOMAIN, f"address_gone_{entry.entry_id}")
            data = {**entry.data, **{key: hit[key] for key in ("id", "url", "street", "locality", "detail")}}
            self.hass.config_entries.async_update_entry(entry, unique_id=unique_id, title=hit_title(hit), data=data)
            await self.hass.config_entries.async_reload(entry.entry_id)
            return self.async_create_entry(data={})
        options = [SelectOptionDict(value=s["id"], label=successor_label(s)) for s in choices]
        return self.async_show_form(
            step_id="omrade",
            description_placeholders={"title": entry.title},
            data_schema=probatio.Schema(
                {
                    probatio.Required("omrade"): SelectSelector(
                        SelectSelectorConfig(options=options, mode=SelectSelectorMode.LIST)
                    )
                }
            ),
        )


async def async_create_fix_flow(
    hass: HomeAssistant, issue_id: str, data: dict[str, str | int | float | None] | None
) -> RepairsFlow:
    return AreaRetiredFlow()
