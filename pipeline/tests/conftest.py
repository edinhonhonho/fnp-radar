import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture(autouse=True)
def sem_rede_nem_espera(monkeypatch):
    """Testes não acessam a internet nem esperam pausas."""
    import radar.principal as principal
    import radar.coleta as coleta
    import radar.triagem as triagem
    import radar.util as util

    monkeypatch.setattr(util, "permitido_por_robots", lambda url: "bloqueado" not in url)
    monkeypatch.setattr(principal.time, "sleep", lambda s: None)
    monkeypatch.setattr(coleta.time, "sleep", lambda s: None)
    monkeypatch.setattr(triagem.time, "sleep", lambda s: None)
