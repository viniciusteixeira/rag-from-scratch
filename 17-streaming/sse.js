/**
 * Server-Sent Events helpers.
 *
 * Wire format (one block per event, blocks separated by a blank line):
 *   event: token
 *   data: {"text":"Olá"}
 */

function formatSseEvent(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Parses as many complete events as possible from `buffer`.
 * Returns the parsed events and the incomplete tail to be prepended to the next chunk.
 */
function parseSseBuffer(buffer) {
  const events = [];
  let rest = buffer;
  let separator;

  while ((separator = rest.indexOf("\n\n")) !== -1) {
    const block = rest.slice(0, separator);
    rest = rest.slice(separator + 2);

    let event = "message";
    const dataLines = [];

    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice("event:".length).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice("data:".length).trimStart());
      }
    }

    if (dataLines.length > 0) {
      events.push({ event, data: JSON.parse(dataLines.join("\n")) });
    }
  }

  return { events, rest };
}

module.exports = { formatSseEvent, parseSseBuffer };
