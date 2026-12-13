"""Import shared notes: `python -m lecture_assistant.shared_notes FOLDER [FOLDER ...]`.

For operators. `apps/api/scripts/render_note.swift` prepares a folder from a PDF;
importing the same slug again replaces the note (ADR 0032).
"""

import argparse
import asyncio
import logging
from pathlib import Path

from lecture_assistant.core.config import get_settings
from lecture_assistant.core.db import create_engine, create_sessionmaker
from lecture_assistant.core.logging import configure_logging
from lecture_assistant.live.storage import LocalAudioStore
from lecture_assistant.shared_notes.service import import_note

logger = logging.getLogger(__name__)


async def main(folders: list[Path]) -> None:
    settings = get_settings()
    configure_logging("shared_notes", settings.log_level)
    engine = create_engine(settings)
    store = LocalAudioStore(settings.audio_store_dir)
    try:
        async with create_sessionmaker(engine)() as db:
            for folder in folders:
                note = await import_note(db, store, folder)
                await db.commit()
                logger.info("imported %s: %d pages", note.slug, note.page_count)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("folders", type=Path, nargs="+")
    asyncio.run(main(parser.parse_args().folders))
