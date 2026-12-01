"""Registra a seleção efetiva e as fases de cada caso no processo do pytest."""

import json
import os
from pathlib import Path

import pytest


def pytest_configure(config):
    config.pluginmanager.register(Recibo(config.rootpath), "odin-recibo-da-sessao")


class Recibo:
    def __init__(self, raiz):
        self.raiz = raiz
        self.arquivos = set()
        self.casos = []
        self.falhas = 0
        self.erros = []

    def pytest_collection_finish(self, session):
        self.arquivos.update(str(item.path) for item in session.items)

    @pytest.hookimpl(optionalhook=True)
    def pytest_xdist_node_collection_finished(self, ids):
        # O controlador do xdist recebe os nodeids coletados, inclusive os de casos não executados.
        self.arquivos.update(str(self.raiz / nodeid.split("::", 1)[0]) for nodeid in ids)

    def pytest_collectreport(self, report):
        if report.failed:
            self.arquivos.add(str(self.raiz / report.nodeid.split("::", 1)[0]))
            self.erros.append(report.longreprtext)

    def pytest_runtest_logreport(self, report):
        if report.when == "call" and not report.skipped:
            self.casos.append(dict(nodeid=report.nodeid, outcome=report.outcome))
            self.falhas += int(report.failed)
        elif report.failed:
            self.erros.append(report.longreprtext)

    def pytest_sessionfinish(self, session):
        # Com xdist o processo principal recebe os relatórios dos workers.
        if hasattr(session.config, "workerinput"):
            return
        dados = dict(arquivos=sorted(self.arquivos), executados=len(self.casos), casos=self.casos,
                     falhas=self.falhas, erros=self.erros)
        Path(os.environ["ODIN_RECIBO"]).write_text(json.dumps(dados), encoding="utf-8")
