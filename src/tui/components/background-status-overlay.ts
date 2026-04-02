import { Box, Container, Markdown, Spacer, Text } from "@mariozechner/pi-tui";
import { markdownTheme, theme } from "../theme/theme.js";

export class BackgroundStatusOverlay extends Container {
  constructor(content: string) {
    super();
    const box = new Box(1, 1, (line) => theme.userBg(line));
    const heading = new Text(theme.header("Background activity"), 0, 0);
    const body = new Markdown(content, 0, 0, markdownTheme, {
      color: (line) => theme.fg(line),
    });

    this.addChild(box);
    box.addChild(new Spacer(1));
    box.addChild(heading);
    box.addChild(new Spacer(1));
    box.addChild(body);
    box.addChild(new Spacer(1));
  }
}
