use buildscope::store::*;
fn main() -> anyhow::Result<()> {
    let args: Vec<_> = std::env::args_os().collect();
    let conn = db(args[1].as_ref())?;
    for p in logs(args[3].as_ref()) {
        println!("{} {:?}", p.display(), import(&conn, args[2].as_ref(), &p));
    }
    println!("history: {}", history(&conn)?.len());
    Ok(())
}
