"""Backward-compatible command parser exports.

The parser lives in command_parser.py to avoid colliding with routers.commands.
"""
from .command_parser import HELP, Parsed, parse

__all__ = ["HELP", "Parsed", "parse"]
